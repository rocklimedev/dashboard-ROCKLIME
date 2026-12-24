const {
  planMongoReferences,
  transferMongoReferences,
  restoreMongoReferences,
} = require('./product-merge.mongo');
const { createHash } = require('node:crypto');
const { Op } = require('sequelize');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const error = (message, status = 400) => Object.assign(new Error(message), { status });
const stable = (value) =>
  Array.isArray(value)
    ? value.map(stable)
    : value instanceof Date
      ? value.toISOString()
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, stable(value[key])]),
          )
        : value;
const hash = (value) =>
  createHash('sha256')
    .update(JSON.stringify(stable(value)))
    .digest('hex');
const json = (value, fallback = {}, label = 'Stored product data') => {
  for (let depth = 0; depth < 3 && typeof value === 'string'; depth++) {
    if (!value.trim()) return fallback;
    try {
      value = JSON.parse(value);
    } catch {
      throw error(`${label} contains invalid JSON. Correct the stored data before merging.`, 409);
    }
  }
  return value ?? fallback;
};
const present = (value) => value != null && String(value).trim() !== '';
const identifierKeys = new Set([
  'id',
  'productId',
  'product_id',
  'parentProductId',
  'masterProductId',
  'isOptionFor',
]);
// These tables have composite unique keys and must be consolidated by mergeStock,
// rather than rewritten before the stock transfer has a chance to combine them.
const stockTransferModels = new Set(['StockBalance', 'StockReservation', 'StockLedger']);

// Printed dispatches can contain two different sets of catalogue details for
// the same post-merge ID. Keep a document-local lookup key for the older line.
function preserveDispatchDetails(snapshot, sourceId, keeperId) {
  const maps = ['productInfo', 'stockBy'];
  if (
    !maps.some(
      (key) =>
        Object.hasOwn(snapshot[key] || {}, sourceId) && Object.hasOwn(snapshot[key], keeperId),
    )
  )
    return snapshot;
  let index = 0;
  let key;
  do {
    key = 'snapshot-' + ++index;
  } while (maps.some((name) => Object.hasOwn(snapshot[name] || {}, key)));
  const copy = { ...snapshot };
  for (const name of maps) {
    if (!Object.hasOwn(snapshot[name] || {}, sourceId)) continue;
    const { [sourceId]: details, ...others } = snapshot[name];
    copy[name] = { ...others, [key]: details };
  }
  copy.items = snapshot.items.map((line) =>
    (line?.productId || line?.id) === sourceId && !line.snapshotInfoKey
      ? { ...line, snapshotInfoKey: key }
      : line,
  );
  return copy;
}

function dispatchLineReference(key, value, id) {
  return (
    key === 'sourceLineKey' &&
    typeof value === 'string' &&
    value.startsWith(id + ':') &&
    /:.+:\d+$/.test(value)
  );
}

// Only exact product identifiers are rewritten. Names, prices, totals and prose stay intact.
function rewriteProductReferences(value, sourceId, keeperId) {
  if (Array.isArray(value))
    return value.map((item) => rewriteProductReferences(item, sourceId, keeperId));
  if (!value || typeof value !== 'object') return value === sourceId ? keeperId : value;
  if (Array.isArray(value.items) && (value.productInfo || value.stockBy))
    value = preserveDispatchDetails(value, sourceId, keeperId);
  if (Object.hasOwn(value, sourceId) && Object.hasOwn(value, keeperId))
    throw error(
      'A record contains both products as keyed entries. Resolve those entries before merging.',
      409,
    );
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key === sourceId ? keeperId : key,
      dispatchLineReference(key, child, sourceId)
        ? keeperId + child.slice(sourceId.length)
        : identifierKeys.has(key) && child === sourceId
          ? keeperId
          : child && typeof child === 'object'
            ? rewriteProductReferences(child, sourceId, keeperId)
            : child,
    ]),
  );
}
function containsReference(value, id) {
  if (Array.isArray(value)) return value.some((item) => containsReference(item, id));
  if (typeof value === 'string') return value === id;
  return (
    !!value &&
    typeof value === 'object' &&
    Object.entries(value).some(
      ([key, child]) =>
        key === id ||
        dispatchLineReference(key, child, id) ||
        (identifierKeys.has(key) && child === id) ||
        (child && typeof child === 'object' && containsReference(child, id)),
    )
  );
}

function createProductMergeService(
  models,
  inspectMongo = planMongoReferences,
  transferStock = mergeStock,
) {
  const { Product, ProductMeta, ProductKeyword, InventoryHistory, ActivityLog, sequelize } = models;
  async function scanDocuments(source, keeperId, transaction, verify = false) {
    const sourceId = source.productId;
    const rows = [];
    const references = [];
    for (const model of Object.values(sequelize.models).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (
        [Product, ProductMeta, ProductKeyword, ActivityLog].includes(model) ||
        model.name === 'OrderActivity'
      )
        continue;
      const conditions = [];
      const attributes = model.rawAttributes || {};
      const directKeys = [...identifierKeys].filter(
        (key) => key !== 'id' && attributes[key] && attributes[key].type?.key !== 'JSON',
      );
      for (const key of directKeys) conditions.push({ [key]: sourceId });
      const jsonKeys = Object.entries(attributes)
        .filter(([, attribute]) => attribute.type?.key === 'JSON')
        .map(([key]) => key);
      for (const key of jsonKeys)
        conditions.push(
          sequelize.where(sequelize.cast(sequelize.col(attributes[key].field || key), 'CHAR'), {
            [Op.like]: `%${sourceId}%`,
          }),
        );
      if (!conditions.length) continue;
      const instances = await model.findAll({
        where: { [Op.or]: conditions },
        transaction,
        lock: transaction.LOCK.UPDATE,
        limit: 10001,
        order: model.primaryKeyAttributes.map((key) => [key, 'ASC']),
      });
      if (instances.length > 10000)
        throw error(`Too many ${model.name} references for an interactive merge.`, 409);
      // Stock counts have a unique (countId, productId) key. Keep the two
      // original quantities in the audit when a count covers both products.
      const countTargets = new Map();
      if (model.name === 'StockCountLine' && instances.length) {
        const targets = await model.findAll({
          where: {
            productId: keeperId,
            countId: { [Op.in]: instances.map((line) => line.countId) },
          },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        for (const target of targets) countTargets.set(target.countId, target);
      }
      let changedRows = 0;
      for (const instance of instances) {
        const before = instance.toJSON(),
          changes = {};
        for (const key of directKeys) if (before[key] === sourceId) changes[key] = keeperId;
        for (const key of jsonKeys) {
          let value;
          try {
            value = json(before[key], null);
          } catch {
            value = before[key];
          }
          if (!containsReference(value, sourceId)) continue;
          // Separate commercial lines can share a product ID without sharing a price.
          changes[key] = rewriteProductReferences(value, sourceId, keeperId);
        }
        if (Object.keys(changes).length) {
          if (verify)
            throw error(
              `A ${model.name} reference still points to the removed product. Refresh the preview.`,
              409,
            );
          if (model === InventoryHistory)
            changes.message =
              `${before.message || ''}\nMerged from ${source.name} (${sourceId}); original quantity after: ${before.quantityAfter}.`.trim();
          const target = countTargets.get(before.countId);
          rows.push({ model, instance, before, changes, target });
          changedRows++;
        }
      }
      if (changedRows)
        references.push({
          storage: 'MySQL',
          model: model.name,
          records: changedRows,
          action: 'transfer',
        });
    }
    return { rows, references };
  }

  async function plan(input, transaction) {
    const { keeperId, sourceId } = input;
    if (
      typeof keeperId !== 'string' ||
      typeof sourceId !== 'string' ||
      !uuid.test(keeperId) ||
      !uuid.test(sourceId) ||
      keeperId === sourceId
    )
      throw error('Select exactly two different products and choose which one to keep.');
    const products = await Product.findAll({
      where: { productId: { [Op.in]: [keeperId, sourceId].sort() } },
      order: [['productId', 'ASC']],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (products.length !== 2)
      throw error('One of the products no longer exists. Refresh inventory.', 409);
    const keeper = products.find((product) => product.productId === keeperId),
      source = products.find((product) => product.productId === sourceId);
    const keeperData = keeper.toJSON(),
      sourceData = source.toJSON();
    const definitions = await ProductMeta.findAll({ raw: true, transaction });
    const slug = (value) =>
      String(value || '')
        .replace(/[_\s-]/g, '')
        .toLowerCase();
    const codeIds = definitions
      .filter((field) => [field.slug, field.title].some((key) => slug(key) === 'companycode'))
      .map((field) => field.id);
    codeIds.push(
      'd11da9f9-3f2e-4536-8236-9671200cca4a',
      'companyCode',
      'company_code',
      'companycode',
    );
    const priceField = definitions.find((field) => slug(field.slug) === 'sellingprice');
    const values = (product) => {
      const meta = json(product.meta);
      const rawCodes = codeIds.map((id) => meta[id]).filter(present);
      const codes = rawCodes.every((code) => ['string', 'number'].includes(typeof code))
        ? [...new Set(rawCodes.map(String))]
        : [];
      const rawPrice = [meta[priceField?.id], meta.sellingPrice, meta.selling_price].find(present);
      return {
        meta,
        codes,
        sellingPrice:
          rawPrice == null || !Number.isFinite(Number(rawPrice)) ? null : Number(rawPrice),
      };
    };
    const keeperValues = values(keeperData),
      sourceValues = values(sourceData);
    const blockers = [];
    if (
      keeperValues.codes.length !== 1 ||
      sourceValues.codes.length !== 1 ||
      keeperValues.codes[0] !== sourceValues.codes[0]
    )
      blockers.push('Products must have the same unambiguous company code.');
    if (!present(keeper.brandId) || keeper.brandId !== source.brandId)
      blockers.push(
        'Both products must have the same brand. Missing or different brands cannot be merged.',
      );
    // Lock the source's children and include them in the reviewed plan.
    const children = await Product.findAll({
      attributes: ['productId'],
      where: { masterProductId: sourceId, productId: { [Op.notIn]: [sourceId, keeperId] } },
      order: [['productId', 'ASC']],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const childIds = children.map((child) => child.productId);
    const promote = childIds.length > 0 || keeper.masterProductId === sourceId;
    for (const product of products)
      if (!Number.isSafeInteger(Number(product.quantity)) || Number(product.quantity) < 0)
        blockers.push(`Invalid stock quantity for ${product.name}.`);
    const keywords = await ProductKeyword.findAll({
      where: { productId: { [Op.in]: [keeperId, sourceId] } },
      raw: true,
      order: [
        ['productId', 'ASC'],
        ['keywordId', 'ASC'],
      ],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const references = [];
    if (childIds.length)
      references.push({
        storage: 'MySQL',
        model: 'Product variants',
        records: childIds.length,
        action: 'transfer',
      });
    const { rows, references: documents } = await scanDocuments(source, keeperId, transaction);
    references.push(...documents);
    const mongoReferences = await inspectMongo(sourceId, keeperId);
    for (const { model, records } of mongoReferences)
      if (records) references.push({ model, records, storage: 'MongoDB', action: 'transfer' });
    const ignored = new Set(['productId', 'product_code', 'createdAt', 'updatedAt', 'quantity']);
    const differences = Object.keys({ ...keeperData, ...sourceData })
      .filter(
        (key) =>
          !ignored.has(key) && hash(keeperData[key] ?? null) !== hash(sourceData[key] ?? null),
      )
      .map((field) => ({
        field,
        keeper: keeperData[field] ?? null,
        source: sourceData[field] ?? null,
      }));
    const fingerprint = hash({
      keeper: keeperData,
      childIds,
      source: sourceData,
      definitions,
      keywords,
      rows: rows.map((row) => ({
        model: row.model.name,
        before: row.before,
        target: row.target?.toJSON(),
      })),
      mongoReferences: mongoReferences.map(({ model, records, digest }) => ({
        model,
        records,
        digest,
      })),
    });
    return {
      mongoReferences,
      keeper,
      source,
      keeperData,
      sourceData,
      childIds,
      promote,
      keeperValues,
      sourceValues,
      priceField,
      keywords,
      rows,
      references,
      blockers: [...new Set(blockers)],
      differences,
      fingerprint,
    };
  }
  const publicPlan = (result) => ({
    keeper: {
      ...result.keeperData,
      companyCode: result.keeperValues.codes.join(' / ') || null,
      sellingPrice: result.keeperValues.sellingPrice,
    },
    source: {
      ...result.sourceData,
      companyCode: result.sourceValues.codes.join(' / ') || null,
      sellingPrice: result.sourceValues.sellingPrice,
    },
    promote: result.promote,
    childCount: result.childIds.length,
    companyCode: result.keeperValues.codes[0] || null,
    fingerprint: result.fingerprint,
    references: result.references,
    blockers: result.blockers,
    differences: result.differences,
    recounts: result.rows.filter(
      ({ target, before }) => target && (target.countedQty == null) !== (before.countedQty == null),
    ).length,
    historyRecordsToTransfer: result.rows.filter((row) => row.model === InventoryHistory).length,
    sourceKeywords: result.keywords.filter((row) => row.productId === result.source.productId)
      .length,
  });
  async function preview(input) {
    return sequelize.transaction((transaction) => plan(input, transaction).then(publicPlan));
  }
  async function merge(input, userId) {
    if (!/^[a-f0-9]{64}$/.test(input.fingerprint || ''))
      throw error('Preview the merge before confirming.');
    if (!['keep', 'sum', 'source', 'custom'].includes(input.stockMode))
      throw error('Choose how to handle stock.');
    if (!['keep', 'source', 'custom'].includes(input.priceMode))
      throw error('Choose which selling price to keep.');
    const applied = [];
    let committing = false;
    try {
      return await sequelize.transaction(async (transaction) => {
        const result = await plan(input, transaction);
        if (result.fingerprint !== input.fingerprint)
          throw error(
            'Products or references changed since the preview. Load a fresh preview before merging.',
            409,
          );
        if (result.blockers.length) throw error(result.blockers.join(' '), 409);
        const name = input.name === undefined ? result.keeper.name : input.name;
        const description =
          input.description === undefined ? result.keeper.description : input.description;
        const imageMode = input.imageMode ?? 'combine';
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 255)
          throw error('Product name must contain between 1 and 255 characters.');
        if (description != null && (typeof description !== 'string' || description.length > 10000))
          throw error('Product description must be text of at most 10000 characters.');
        if (!['combine', 'keep', 'source'].includes(imageMode))
          throw error('Choose which product images to keep.');
        const keeperQuantity = Number(result.keeper.quantity),
          sourceQuantity = Number(result.source.quantity);
        const quantity =
          input.stockMode === 'sum'
            ? keeperQuantity + sourceQuantity
            : input.stockMode === 'source'
              ? sourceQuantity
              : input.stockMode === 'custom'
                ? input.quantity
                : keeperQuantity;
        if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 2147483647)
          throw error('Final stock must be a nonnegative whole number within the stock limit.');
        const sellingPrice =
          input.priceMode === 'source'
            ? result.sourceValues.sellingPrice
            : input.priceMode === 'custom'
              ? input.sellingPrice
              : result.keeperValues.sellingPrice;
        if (
          sellingPrice != null &&
          (typeof sellingPrice !== 'number' ||
            !Number.isFinite(sellingPrice) ||
            sellingPrice < 0 ||
            sellingPrice > 999999999999)
        )
          throw error('Final selling price must be a valid nonnegative number.');
        if (input.priceMode !== 'keep' && sellingPrice == null)
          throw error('Enter a selling price or choose a product with a price set.');
        if (input.priceMode !== 'keep' && !result.priceField)
          throw error('Selling price metadata definition is missing.');
        // Preserve the keeper's identity and business-field choices; only fill absent metadata.
        const meta = { ...result.keeperValues.meta };
        for (const [key, value] of Object.entries(result.sourceValues.meta))
          if (!present(meta[key])) meta[key] = value;
        if (result.priceField) {
          if (sellingPrice == null) delete meta[result.priceField.id];
          else meta[result.priceField.id] = Math.round(sellingPrice * 100) / 100;
        }
        for (const key of ['sellingPrice', 'selling_price'])
          if (Object.hasOwn(meta, key)) {
            if (sellingPrice == null) delete meta[key];
            else meta[key] = Math.round(sellingPrice * 100) / 100;
          }
        const keeperImages = json(result.keeper.images, [], 'Kept product images'),
          sourceImages = json(result.source.images, [], 'Removed product images');
        if (!Array.isArray(keeperImages) || !Array.isArray(sourceImages))
          throw error('Product images must be valid arrays.');
        const images = [
          ...new Map(
            (imageMode === 'keep'
              ? keeperImages
              : imageMode === 'source'
                ? sourceImages
                : [...keeperImages, ...sourceImages]
            ).map((image) => [hash(image), image]),
          ).values(),
        ];
        const mergedCounts = [];
        for (const row of result.rows) {
          if (stockTransferModels.has(row.model.name)) continue;
          const { target, before } = row;
          if (!target) {
            await row.instance.update(row.changes, { transaction, silent: true });
            continue;
          }
          mergedCounts.push({ source: before, keeper: target.toJSON() });
          await target.update(
            {
              systemQty: Number(target.systemQty) + Number(before.systemQty),
              countedQty:
                target.countedQty == null || before.countedQty == null
                  ? null
                  : Number(target.countedQty) + Number(before.countedQty),
            },
            { transaction, silent: true },
          );
          await row.instance.destroy({ transaction });
        }
        const keeperKeywords = new Set(
          result.keywords
            .filter((row) => row.productId === input.keeperId)
            .map((row) => row.keywordId),
        );
        for (const keyword of result.keywords.filter((row) => row.productId === input.sourceId))
          if (!keeperKeywords.has(keyword.keywordId)) {
            await ProductKeyword.create(
              { productId: input.keeperId, keywordId: keyword.keywordId },
              { transaction },
            );
            keeperKeywords.add(keyword.keywordId);
          }
        await ProductKeyword.destroy({
          where: { productId: input.sourceId },
          transaction,
        });
        await result.keeper.update(
          {
            meta,
            images,
            name: name.trim(),
            description,
            ...(result.promote ? { masterProductId: null, isMaster: true } : {}),
          },
          { transaction },
        );
        if (result.childIds.length) {
          await Product.update(
            { masterProductId: input.keeperId },
            {
              where: { productId: { [Op.in]: result.childIds } },
              transaction,
            },
          );
        }
        await transferStock(input.sourceId, input.keeperId, quantity, userId, transaction);
        // Stock synchronization updates through another model instance; audit the saved balance.
        await result.keeper.reload({ transaction });
        const history = await InventoryHistory.create(
          {
            productId: input.keeperId,
            change: quantity - keeperQuantity,
            quantityAfter: quantity,
            action: 'correction',
            userId,
            message: `Merged ${result.source.name} (${input.sourceId}) into ${result.keeper.name}. Stock mode: ${input.stockMode}; old stocks ${keeperQuantity} and ${sourceQuantity}; final stock ${quantity}. Transferred history retains original balances. ${String(input.note || '').slice(0, 2000)}`,
          },
          { transaction },
        );
        const audit = await ActivityLog.create(
          {
            userId,
            contextTag: 'CATALOG',
            subContext: 'PRODUCT',
            action: 'PRODUCTS_MERGED',
            entityId: input.keeperId,
            entityName: result.keeper.name,
            severity: 'warning',
            description: `Merged ${input.sourceId} into ${input.keeperId}`,
            oldValues: { keeper: result.keeperData, source: result.sourceData },
            newValues: result.keeper.toJSON(),
            metadata: {
              stockMode: input.stockMode,
              priceMode: input.priceMode,
              imageMode,
              historyRecordId: history.id,
              reparentedProductIds: result.childIds,
              mergedCounts,
              movedReferences: result.references,
              mongoTransfers: result.mongoReferences.map(({ model, updates }) => ({
                model,
                documents: updates.map(({ before, set }) => ({
                  id: String(before._id),
                  paths: Object.keys(set),
                })),
              })),
              transferredRecords: result.rows.map((row) => ({
                model: row.model.name,
                primaryKey: Object.fromEntries(
                  row.model.primaryKeyAttributes.map((key) => [key, row.before[key]]),
                ),
              })),
              originalKeywords: result.keywords,
              note: String(input.note || '').slice(0, 2000),
            },
          },
          { transaction },
        );
        // JSON snapshots have no foreign keys. Check persisted rows inside the
        // transaction before accepting the transfer or deleting the source.
        await scanDocuments(result.source, input.keeperId, transaction, true);
        if (
          (await Product.count({ where: { masterProductId: input.sourceId }, transaction })) ||
          (await ProductKeyword.count({ where: { productId: input.sourceId }, transaction }))
        )
          throw error('Product links changed during the merge. Refresh the preview.', 409);
        await transferMongoReferences(result.mongoReferences, applied);
        if ((await inspectMongo(input.sourceId, input.keeperId)).some((group) => group.records))
          throw error(
            'New product references appeared during the merge. Refresh the preview.',
            409,
          );
        await result.source.destroy({ transaction });
        committing = true;
        return {
          message: 'Products merged successfully.',
          keeperId: input.keeperId,
          removedProductId: input.sourceId,
          quantity,
          sellingPrice,
          auditId: audit.activityLogId,
          historyRecordsTransferred: result.rows.filter((row) => row.model === InventoryHistory)
            .length,
        };
      });
    } catch (failure) {
      // A lost SQL commit acknowledgement must not restore pointers to a deleted product.
      if (committing && applied.length) {
        const source = await Product.findByPk(input.sourceId, { useMaster: true }).catch(
          () => null,
        );
        if (!source) {
          console.error('Verify product merge commit', input.sourceId, input.keeperId, failure);
          throw error(
            'SQL commit could not be confirmed. Check the product and merge audit before retrying.',
            503,
          );
        }
      }
      if (applied.length) await restoreMongoReferences(applied);
      throw failure;
    }
  }
  return { preview, merge };
}

// Move the source product's stock (balances, reservations, ledger) onto the
// keeper, then set the keeper's available stock to the chosen final figure.
async function mergeStock(sourceId, keeperId, finalAvailable, userId, transaction) {
  const stock = require('../stock/stock.service');
  const { StockBalance, StockReservation, StockLedger } = require('../../models');
  const t = transaction;
  for (const r of await StockReservation.findAll({
    where: { productId: sourceId },
    transaction: t,
  })) {
    const [keep] = await StockReservation.findOrCreate({
      where: { orderId: r.orderId, productId: keeperId, warehouseId: r.warehouseId },
      defaults: {
        orderId: r.orderId,
        orderNo: r.orderNo,
        productId: keeperId,
        warehouseId: r.warehouseId,
        quantity: 0,
        status: r.status,
      },
      transaction: t,
    });
    if (keep.id !== r.id) {
      await keep.update(
        {
          quantity: keep.quantity + (r.status === 'ACTIVE' ? r.quantity : 0),
          status: r.status === 'ACTIVE' || keep.status === 'ACTIVE' ? 'ACTIVE' : keep.status,
        },
        { transaction: t },
      );
      await r.destroy({ transaction: t });
    }
  }
  for (const b of await StockBalance.findAll({ where: { productId: sourceId }, transaction: t })) {
    const [keep] = await StockBalance.findOrCreate({
      where: { productId: keeperId, warehouseId: b.warehouseId },
      defaults: { productId: keeperId, warehouseId: b.warehouseId },
      transaction: t,
    });
    await keep.update(
      {
        onHand: keep.onHand + b.onHand,
        reserved: keep.reserved + b.reserved,
        incoming: keep.incoming + b.incoming,
        damaged: keep.damaged + b.damaged,
      },
      { transaction: t },
    );
    await b.destroy({ transaction: t });
  }
  await StockLedger.update(
    { productId: keeperId },
    { where: { productId: sourceId }, transaction: t },
  );
  const { totals } = await stock.productStock(keeperId, { t });
  await stock.setOnHand(
    {
      productId: keeperId,
      counted:
        Math.max(finalAvailable, 0) +
        totals.reserved -
        (totals.onHand - (await defaultOnHand(keeperId, t))),
      reason: `Merged with product ${sourceId}`,
      userId,
    },
    { t },
  );
  await stock.syncProductQuantity(keeperId, t);
}

// On-hand in the default godown (setOnHand works on one godown at a time)
async function defaultOnHand(productId, t) {
  const stock = require('../stock/stock.service');
  const { StockBalance } = require('../../models');
  const wh = await stock.getDefaultWarehouse(t);
  const b = await StockBalance.findOne({
    where: { productId, warehouseId: wh.id },
    transaction: t,
  });
  return b ? b.onHand : 0;
}

module.exports = {
  createProductMergeService,
  rewriteProductReferences,
  containsReference,
};

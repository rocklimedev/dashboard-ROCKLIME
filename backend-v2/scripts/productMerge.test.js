const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize, DataTypes } = require('sequelize');
const {
  createProductMergeService,
  rewriteProductReferences,
} = require('../modules/products/product-merge.service');
const keeperId = '11111111-1111-4111-8111-111111111111';
const sourceId = '22222222-2222-4222-8222-222222222222';
const { planMongoReferences } = require('../modules/products/product-merge.mongo');
async function fixture(registry) {
  const sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  const Product = sequelize.define('Product', {
    productId: { type: DataTypes.UUID, primaryKey: true },
    name: DataTypes.STRING,
    description: DataTypes.TEXT,
    product_code: { type: DataTypes.STRING, unique: true },
    quantity: DataTypes.INTEGER,
    meta: DataTypes.JSON,
    images: DataTypes.JSON,
    brandId: DataTypes.STRING,
    masterProductId: DataTypes.UUID,
    isMaster: DataTypes.BOOLEAN,
    variantOptions: DataTypes.JSON,
    variantKey: DataTypes.STRING,
    skuSuffix: DataTypes.STRING,
    status: DataTypes.STRING,
  });
  const ProductMeta = sequelize.define('ProductMeta', {
    id: { type: DataTypes.STRING, primaryKey: true },
    slug: DataTypes.STRING,
  });
  const ProductKeyword = sequelize.define('ProductKeyword', {
    productId: {
      type: DataTypes.UUID,
      primaryKey: true,
      references: { model: Product, key: 'productId' },
      onDelete: 'CASCADE',
    },
    keywordId: { type: DataTypes.STRING, primaryKey: true },
  });
  const InventoryHistory = sequelize.define('InventoryHistory', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    productId: {
      type: DataTypes.UUID,
      references: { model: Product, key: 'productId' },
      onDelete: 'RESTRICT',
    },
    change: DataTypes.INTEGER,
    quantityAfter: DataTypes.INTEGER,
    action: DataTypes.STRING,
    userId: DataTypes.STRING,
    message: DataTypes.TEXT,
  });
  const ActivityLog = sequelize.define('ActivityLog', {
    activityLogId: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    userId: DataTypes.STRING,
    contextTag: DataTypes.STRING,
    subContext: DataTypes.STRING,
    action: DataTypes.STRING,
    entityId: DataTypes.STRING,
    entityName: DataTypes.STRING,
    severity: DataTypes.STRING,
    description: DataTypes.STRING,
    oldValues: DataTypes.JSON,
    newValues: DataTypes.JSON,
    metadata: DataTypes.JSON,
  });
  const Order = sequelize.define('Order', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    products: DataTypes.JSON,
    total: DataTypes.INTEGER,
  });
  const CreditItem = sequelize.define('CreditItem', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    productId: {
      type: DataTypes.UUID,
      references: { model: Product, key: 'productId' },
      onDelete: 'RESTRICT',
    },
    price: DataTypes.INTEGER,
  });
  await sequelize.sync({ force: true });
  await ProductMeta.bulkCreate([
    { id: 'code', slug: 'companyCode' },
    { id: 'price', slug: 'sellingPrice' },
  ]);
  await Product.bulkCreate([
    {
      productId: keeperId,
      name: 'Kept basin',
      product_code: 'KEEP',
      quantity: 20,
      brandId: 'same-brand',
      status: 'active',
      meta: { code: 'CODE', price: 200, color: 'white' },
      images: ['one.jpg'],
    },
    {
      productId: sourceId,
      name: 'Duplicate basin',
      product_code: 'REMOVE',
      quantity: 10,
      brandId: 'same-brand',
      status: 'active',
      meta: { code: 'CODE', price: 100, color: 'white', extra: 'preserve' },
      images: ['one.jpg', 'two.jpg'],
    },
  ]);
  await ProductKeyword.bulkCreate([
    { productId: keeperId, keywordId: 'shared' },
    { productId: sourceId, keywordId: 'shared' },
    { productId: sourceId, keywordId: 'extra' },
  ]);
  const originalHistory = await InventoryHistory.create({
    productId: sourceId,
    change: 10,
    quantityAfter: 10,
    action: 'add-stock',
    userId: 'original-actor',
    message: 'Original stock',
    createdAt: new Date('2026-07-24T00:00:00Z'),
  });
  let mongo = [];
  const models = { sequelize, Product, ProductMeta, ProductKeyword, InventoryHistory, ActivityLog };
  const service = createProductMergeService(
    models,
    registry
      ? (source, keeper) => planMongoReferences(source, keeper, registry)
      : async () => mongo,
    async (_sourceId, keptId, quantity, _userId, transaction) => {
      await Product.update({ quantity }, { where: { productId: keptId }, transaction });
    },
  );
  return {
    ...models,
    Order,
    CreditItem,
    service,
    originalHistory,
    setMongo: (value) => {
      mongo = value;
    },
    close: () => sequelize.close(),
  };
}
const choices = (preview) => ({
  keeperId,
  sourceId,
  fingerprint: preview.fingerprint,
  stockMode: 'sum',
  priceMode: 'source',
});
test('stock references with overlapping unique keys are left to the stock consolidation service', async () => {
  const f = await fixture();
  try {
    const StockBalance = f.sequelize.define('StockBalance', {
      productId: { type: DataTypes.UUID, allowNull: false, unique: 'productWarehouse' },
      warehouseId: { type: DataTypes.STRING, allowNull: false, unique: 'productWarehouse' },
      onHand: DataTypes.INTEGER,
    });
    await StockBalance.sync();
    await StockBalance.bulkCreate([
      { productId: keeperId, warehouseId: 'main', onHand: 20 },
      { productId: sourceId, warehouseId: 'main', onHand: 10 },
    ]);
    let transferred = false;
    const service = createProductMergeService(
      f,
      async () => [],
      async (removed, kept, quantity, _userId, transaction) => {
        assert.equal(await StockBalance.count({ where: { productId: removed }, transaction }), 1);
        await StockBalance.destroy({ where: { productId: removed }, transaction });
        await StockBalance.update(
          { onHand: quantity },
          { where: { productId: kept }, transaction },
        );
        await f.Product.update({ quantity }, { where: { productId: kept }, transaction });
        transferred = true;
      },
    );
    const preview = await service.preview({ keeperId, sourceId });
    assert.ok(preview.references.some((reference) => reference.model === 'StockBalance'));
    await service.merge(choices(preview), 'merger');
    assert.equal(transferred, true);
    assert.equal(await StockBalance.count(), 1);
    assert.equal((await StockBalance.findOne()).onHand, 30);
    assert.equal(await f.Product.findByPk(sourceId), null);
  } finally {
    await f.close();
  }
});

test('legacy empty and serialized image values merge without JSON parse errors', async () => {
  for (const images of ['', '  ', null, 'null', JSON.stringify(JSON.stringify(['legacy.jpg']))]) {
    const f = await fixture();
    try {
      await f.Product.update({ images, variantOptions: '' }, { where: { productId: sourceId } });
      const preview = await f.service.preview({ keeperId, sourceId });
      await f.service.merge(choices(preview), 'merger');
      assert.deepEqual(
        (await f.Product.findByPk(keeperId)).images,
        images?.includes('legacy.jpg') ? ['one.jpg', 'legacy.jpg'] : ['one.jpg'],
      );
      assert.equal(await f.Product.findByPk(sourceId), null);
    } finally {
      await f.close();
    }
  }
});

test('malformed image JSON gives a useful conflict and leaves products unchanged', async () => {
  const f = await fixture();
  try {
    await f.Product.update({ images: '[broken' }, { where: { productId: sourceId } });
    const preview = await f.service.preview({ keeperId, sourceId });
    await assert.rejects(
      f.service.merge(choices(preview), 'merger'),
      (error) =>
        error.status === 409 &&
        error.message.includes('Removed product images contains invalid JSON'),
    );
    assert.equal(await f.Product.count(), 2);
    assert.equal((await f.Product.findByPk(keeperId)).quantity, 20);
    assert.equal(await f.ActivityLog.count(), 0);
  } finally {
    await f.close();
  }
});

test('merge saves chosen details and source images while deleting the duplicate', async () => {
  const f = await fixture();
  try {
    const preview = await f.service.preview({ keeperId, sourceId });
    await f.service.merge(
      {
        ...choices(preview),
        name: '  Final basin  ',
        description: 'Chosen description',
        imageMode: 'source',
      },
      'merger',
    );
    const product = await f.Product.findByPk(keeperId);
    assert.equal(product.name, 'Final basin');
    assert.equal(product.description, 'Chosen description');
    assert.deepEqual(product.images, ['one.jpg', 'two.jpg']);
    assert.equal(await f.Product.findByPk(sourceId), null);
    const audit = await f.ActivityLog.findOne();
    assert.equal(audit.newValues.name, 'Final basin');
    assert.equal(audit.metadata.imageMode, 'source');
  } finally {
    await f.close();
  }
});

test('invalid merge details leave both products unchanged; keeping images excludes source images', async () => {
  const f = await fixture();
  try {
    const preview = await f.service.preview({ keeperId, sourceId });
    for (const details of [
      { name: ' ' },
      { name: 'x'.repeat(256) },
      { description: {} },
      { imageMode: 'invalid' },
    ]) {
      await assert.rejects(f.service.merge({ ...choices(preview), ...details }, 'merger'));
      assert.equal(await f.Product.count(), 2);
      assert.equal((await f.Product.findByPk(keeperId)).name, 'Kept basin');
      assert.equal(await f.ActivityLog.count(), 0);
    }
    await f.service.merge({ ...choices(preview), imageMode: 'keep' }, 'merger');
    assert.deepEqual((await f.Product.findByPk(keeperId)).images, ['one.jpg']);
  } finally {
    await f.close();
  }
});
test('merge combines chosen stock, transfers SQL references/history, unions keywords and writes a full audit', async () => {
  const fixtureData = await fixture();
  const {
    service,
    Product,
    InventoryHistory,
    ProductKeyword,
    ActivityLog,
    Order,
    CreditItem,
    originalHistory,
  } = fixtureData;
  try {
    const order = await Order.create({
      products: [
        { productId: sourceId, name: 'Historical name', price: 80, quantity: 2, total: 160 },
      ],
      total: 160,
    });
    await CreditItem.create({ productId: sourceId, price: 80 });
    const preview = await service.preview({ keeperId, sourceId });
    assert.equal(preview.blockers.length, 0);
    assert.equal(preview.historyRecordsToTransfer, 1);
    const result = await service.merge(choices(preview), 'merger');
    assert.equal(result.quantity, 30);
    assert.equal(result.sellingPrice, 100);
    assert.equal(await Product.findByPk(sourceId), null);
    const keeper = await Product.findByPk(keeperId);
    assert.equal(keeper.name, 'Kept basin');
    assert.equal(keeper.product_code, 'KEEP');
    assert.equal(keeper.meta.price, 100);
    assert.equal(keeper.meta.extra, 'preserve');
    assert.deepEqual(keeper.images, ['one.jpg', 'two.jpg']);
    assert.equal(await ProductKeyword.count({ where: { productId: keeperId } }), 2);
    const history = await InventoryHistory.findByPk(originalHistory.id);
    assert.equal(history.productId, keeperId);
    assert.equal(history.quantityAfter, 10);
    assert.equal(history.userId, 'original-actor');
    assert.equal(history.createdAt.toISOString(), '2026-07-24T00:00:00.000Z');
    assert.ok(history.message.includes(sourceId));
    assert.equal(
      (await InventoryHistory.findOne({ where: { action: 'correction' } })).userId,
      'merger',
    );
    const updatedOrder = await Order.findByPk(order.id);
    assert.deepEqual(updatedOrder.products, [
      { productId: keeperId, name: 'Historical name', price: 80, quantity: 2, total: 160 },
    ]);
    assert.equal(updatedOrder.total, 160);
    assert.equal((await CreditItem.findOne()).productId, keeperId);
    const audit = await ActivityLog.findByPk(result.auditId);
    assert.equal(audit.oldValues.source.productId, sourceId);
    assert.equal(audit.oldValues.keeper.quantity, 20);
    assert.equal(audit.newValues.quantity, 30);
    await assert.rejects(service.merge(choices(preview), 'merger'), /no longer exists/);
  } finally {
    await fixtureData.close();
  }
});
test('keep stock avoids double-counting, and explicit zero prices are supported', async () => {
  const f = await fixture();
  try {
    const preview = await f.service.preview({ keeperId, sourceId });
    const result = await f.service.merge(
      { ...choices(preview), stockMode: 'keep', priceMode: 'custom', sellingPrice: 0 },
      'merger',
    );
    assert.equal(result.quantity, 20);
    assert.equal((await f.Product.findByPk(keeperId)).meta.price, 0);
  } finally {
    await f.close();
  }
});
test('stale data and new references reject the entire merge', async () => {
  const f = await fixture();
  try {
    const preview = await f.service.preview({ keeperId, sourceId });
    await f.Product.update({ quantity: 25 }, { where: { productId: keeperId } });
    await assert.rejects(f.service.merge(choices(preview), 'merger'), /changed since the preview/);
    assert.equal(await f.Product.count(), 2);
    assert.equal(await f.ActivityLog.count(), 0);
    const fresh = await f.service.preview({ keeperId, sourceId });
    f.setMongo([{ model: 'Cart', records: 1 }]);
    await assert.rejects(f.service.merge(choices(fresh), 'merger'), /changed since the preview/);
    const updated = await f.service.preview({ keeperId, sourceId });
    assert.ok(updated.references.some((r) => r.model === 'Cart' && r.action === 'transfer'));
    assert.equal(await f.Product.count(), 2);
  } finally {
    await f.close();
  }
});
test('audit failure rolls back stock, history transfers, references and keyword writes', async () => {
  const f = await fixture();
  try {
    await f.CreditItem.create({ productId: sourceId, price: 80 });
    const preview = await f.service.preview({ keeperId, sourceId });
    f.ActivityLog.addHook('beforeCreate', () => {
      throw Error('Audit unavailable');
    });
    await assert.rejects(f.service.merge(choices(preview), 'merger'), /Audit unavailable/);
    assert.equal(await f.Product.count(), 2);
    assert.equal((await f.Product.findByPk(keeperId)).quantity, 20);
    assert.equal((await f.InventoryHistory.findByPk(f.originalHistory.id)).productId, sourceId);
    assert.equal((await f.CreditItem.findOne()).productId, sourceId);
    assert.equal(await f.ProductKeyword.count({ where: { productId: sourceId } }), 2);
    assert.equal(await f.InventoryHistory.count({ where: { action: 'correction' } }), 0);
  } finally {
    await f.close();
  }
});
test('different brands and codes block merges', async () => {
  const f = await fixture();
  try {
    await f.Product.update(
      {
        brandId: 'different',
        meta: { code: 'OTHER', price: 100 },
        variantOptions: { color: 'red' },
      },
      { where: { productId: sourceId } },
    );
    const blocked = await f.service.preview({ keeperId, sourceId });
    assert.equal(blocked.keeper.companyCode, 'CODE');
    assert.equal(blocked.source.companyCode, 'OTHER');
    assert.ok(blocked.blockers.some((reason) => reason.includes('company code')));
    assert.ok(blocked.blockers.some((reason) => reason.includes('brands')));

    await assert.rejects(f.service.merge(choices(blocked), 'merger'), /company code/);
    assert.equal(await f.Product.count(), 2);
  } finally {
    await f.close();
  }
});
test('reference rewriting changes exact identifiers and preserves financial snapshots and literal prose', () => {
  const value = {
    products: [
      {
        id: sourceId,
        productId: sourceId,
        price: 100,
        total: 500,
        description: `Ref ${sourceId}`,
        name: sourceId,
      },
    ],
    map: { [sourceId]: { quantity: 5 } },
    productIds: [sourceId],
  };
  const output = rewriteProductReferences(value, sourceId, keeperId);
  assert.equal(output.products[0].id, keeperId);
  assert.equal(output.products[0].productId, keeperId);
  assert.equal(output.products[0].price, 100);
  assert.equal(output.products[0].total, 500);
  assert.equal(output.products[0].description, `Ref ${sourceId}`);
  assert.deepEqual(output.map[keeperId], { quantity: 5 });
  assert.equal(value.products[0].id, sourceId);
  assert.equal(output.products[0].name, sourceId);
  assert.deepEqual(output.productIds, [keeperId]);
});

test('different master IDs and variant details keep the chosen product family', async () => {
  const f = await fixture();
  try {
    const master = '33333333-3333-4333-8333-333333333333';
    await f.Product.update(
      { masterProductId: master, variantKey: 'red' },
      { where: { productId: keeperId } },
    );
    await f.Product.update(
      {
        masterProductId: '44444444-4444-4444-8444-444444444444',
        variantOptions: { color: 'blue' },
        variantKey: 'blue',
        skuSuffix: '-B',
      },
      { where: { productId: sourceId } },
    );
    const plan = await f.service.preview({ keeperId, sourceId });
    assert.deepEqual(plan.blockers, []);
    await f.service.merge(choices(plan), 'merger');
    const kept = await f.Product.findByPk(keeperId);
    assert.equal(kept.masterProductId, master);
    assert.equal(kept.variantKey, 'red');
  } finally {
    await f.close();
  }
});
test('a kept child becomes master and receives siblings without a self-link', async () => {
  const f = await fixture();
  try {
    const sibling = '33333333-3333-4333-8333-333333333333';
    await f.Product.update({ masterProductId: sourceId }, { where: { productId: keeperId } });
    await f.Product.update({ isMaster: true }, { where: { productId: sourceId } });
    const before = await f.service.preview({ keeperId, sourceId });
    await f.Product.create({ productId: sibling, product_code: 'SIB', masterProductId: sourceId });
    await assert.rejects(f.service.merge(choices(before), 'merger'));
    const plan = await f.service.preview({ keeperId, sourceId });
    assert.equal(plan.childCount, 1);
    await f.service.merge(choices(plan), 'merger');
    const kept = await f.Product.findByPk(keeperId);
    assert.equal(kept.masterProductId, null);
    assert.equal(kept.isMaster, true);
    assert.equal((await f.Product.findByPk(sibling)).masterProductId, keeperId);
  } finally {
    await f.close();
  }
});
test('company codes must match literally and both brands must be present', async () => {
  const f = await fixture();
  try {
    for (const code of ['code', 'CO-DE', 'CODE ', null]) {
      await f.Product.update({ meta: { code, price: 100 } }, { where: { productId: sourceId } });
      const plan = await f.service.preview({ keeperId, sourceId });
      assert.ok(plan.blockers.some((reason) => reason.includes('company code')));
    }
    await f.Product.update({ brandId: null, meta: { code: 'CODE', price: 100 } }, { where: {} });
    const plan = await f.service.preview({ keeperId, sourceId });
    assert.ok(plan.blockers.some((reason) => reason.includes('brand')));
  } finally {
    await f.close();
  }
});

test('merge relinks quotation and dispatch snapshots without collapsing commercial lines', async () => {
  const f = await fixture();
  try {
    const Quotation = f.sequelize.define('Quotation', {
      products: { type: DataTypes.JSON, field: 'product_snapshot' },
    });
    const Dispatch = f.sequelize.define('OrderDispatch', {
      product_id: DataTypes.UUID,
      items: DataTypes.JSON,
    });
    await Quotation.sync();
    await Dispatch.sync();
    const lines = [
      { productId: sourceId, quantity: 2, price: 100, discount: 10, tax: 18, total: 212.4 },
      { productId: keeperId, quantity: 1, price: 75, total: 75 },
    ];
    const quote = await Quotation.create({ products: lines });
    const dispatch = await Dispatch.create({
      product_id: sourceId,
      items: { deliveries: [{ lines }], notes: sourceId },
    });
    const preview = await f.service.preview({ keeperId, sourceId });
    await f.service.merge(choices(preview), 'merger');
    const expected = lines.map((line) => ({ ...line, productId: keeperId }));
    assert.deepEqual((await quote.reload()).products, expected);
    await dispatch.reload();
    assert.equal(dispatch.product_id, keeperId);
    assert.deepEqual(dispatch.items, { deliveries: [{ lines: expected }], notes: sourceId });
  } finally {
    await f.close();
  }
});

test('a remaining SQL document reference cancels deletion and rolls back transfers', async () => {
  const f = await fixture();
  try {
    const order = await f.Order.create({ products: [{ productId: sourceId, quantity: 3 }] });
    const preview = await f.service.preview({ keeperId, sourceId });
    f.Order.afterUpdate(async (_, { transaction }) => {
      await f.Order.create({ products: [{ productId: sourceId }] }, { transaction });
    });
    await assert.rejects(f.service.merge(choices(preview), 'merger'), /Order reference still/);
    assert.equal(await f.Order.count(), 1);
    assert.deepEqual((await order.reload()).products, [{ productId: sourceId, quantity: 3 }]);
    assert.ok(await f.Product.findByPk(sourceId));
    assert.equal(await f.ActivityLog.count(), 0);
  } finally {
    await f.close();
  }
});

function mongoFixture() {
  return ['QuotationItem', 'OrderItem', 'Cart', 'QuotationVersion', 'PoItem', 'FgsItem'].map(
    (model, i) => {
      const items = [
        { productId: keeperId, price: 120, quantity: 1 },
        { productId: sourceId, price: 90, quantity: 3, discount: 5, notes: sourceId },
      ];
      if (model === 'QuotationItem')
        Object.assign(items[0], { parentProductId: sourceId, isOptionFor: sourceId });
      const version = model === 'QuotationVersion';
      const doc = version
        ? {
            _id: i,
            quotationItems: items,
            quotationData: { products: [{ id: sourceId, total: 270 }] },
          }
        : { _id: i, items };
      const roots = version ? ['quotationItems', 'quotationData.products'] : ['items'];
      const get = (path) => path.split('.').reduce((obj, key) => obj[key], doc);
      const collection = {
        find(filter) {
          const hit = filter.$or.some((condition) => {
            const [key] = Object.keys(condition);
            return roots.some(
              (root) =>
                key.startsWith(root + '.') &&
                get(root).some((line) => line[key.slice(root.length + 1)] === condition[key]),
            );
          });
          return {
            sort() {
              return this;
            },
            limit() {
              return this;
            },
            async toArray() {
              return hit ? [structuredClone(doc)] : [];
            },
          };
        },
        async updateOne(filter, { $set }) {
          for (const [path, current] of Object.entries(filter))
            assert.deepEqual(get(path), current);
          for (const [path, value] of Object.entries($set)) {
            const parts = path.split('.');
            const field = parts.pop();
            get(parts.join('.'))[field] = value;
          }
          return { modifiedCount: 1 };
        },
      };
      return { model, doc, roots, collection };
    },
  );
}
test('merge transfers Mongo item references, quotation versions and overlapping SQL lines without repricing', async () => {
  const registry = mongoFixture();
  const f = await fixture(registry);
  try {
    const order = await f.Order.create({
      products: [
        { id: sourceId, price: 90, quantity: 3 },
        { id: keeperId, price: 120, quantity: 1 },
      ],
    });
    const plan = await f.service.preview({ keeperId, sourceId });
    assert.deepEqual(plan.blockers, []);
    assert.equal(
      plan.references.filter((r) => r.storage === 'MongoDB' && r.action === 'transfer').length,
      6,
    );
    assert.equal(registry[0].doc.items[1].productId, sourceId);
    await f.service.merge(choices(plan), 'merger');
    for (const { doc } of registry) {
      const lines = doc.items || doc.quotationItems;
      assert.deepEqual(lines[1], {
        productId: keeperId,
        price: 90,
        quantity: 3,
        discount: 5,
        notes: sourceId,
      });
      assert.equal(lines[0].price, 120);
    }
    assert.equal(registry[0].doc.items[0].isOptionFor, keeperId);
    assert.equal(registry[0].doc.items[0].parentProductId, keeperId);
    assert.deepEqual(registry[3].doc.quotationData.products, [{ id: keeperId, total: 270 }]);
    assert.deepEqual((await order.reload()).products, [
      { id: keeperId, price: 90, quantity: 3 },
      { id: keeperId, price: 120, quantity: 1 },
    ]);
  } finally {
    await f.close();
  }
});
test('changed Mongo content invalidates preview and a later write failure restores earlier documents and SQL', async () => {
  const registry = mongoFixture();
  const f = await fixture(registry);
  try {
    const first = await f.service.preview({ keeperId, sourceId });
    registry[1].doc.items[1].price = 100;
    await assert.rejects(f.service.merge(choices(first), 'merger'), /changed since/);
    const before = structuredClone(registry.map((r) => r.doc));
    const plan = await f.service.preview({ keeperId, sourceId });
    registry[5].collection.updateOne = async () => ({ modifiedCount: 0 });
    await assert.rejects(f.service.merge(choices(plan), 'merger'), /changed during/);
    assert.deepEqual(
      registry.map((r) => r.doc),
      before,
    );
    assert.equal(await f.Product.count(), 2);
    assert.equal(await f.ActivityLog.count(), 0);
  } finally {
    await f.close();
  }
});
test('overlapping stock counts combine complete quantities and leave incomplete counts pending', async () => {
  const f = await fixture();
  try {
    const Lines = f.sequelize.define(
      'StockCountLine',
      {
        countId: DataTypes.STRING,
        productId: DataTypes.STRING,
        systemQty: DataTypes.INTEGER,
        countedQty: DataTypes.INTEGER,
      },
      { indexes: [{ unique: true, fields: ['countId', 'productId'] }] },
    );
    await Lines.sync();
    for (const countId of ['full', 'partial'])
      await Lines.bulkCreate([
        { countId, productId: keeperId, systemQty: 4, countedQty: 5 },
        { countId, productId: sourceId, systemQty: 2, countedQty: countId === 'full' ? 1 : null },
      ]);
    const plan = await f.service.preview({ keeperId, sourceId });
    assert.equal(plan.recounts, 1);
    await f.service.merge(choices(plan), 'merger');
    assert.equal(await Lines.count(), 2);
    for (const line of await Lines.findAll()) {
      assert.equal(line.productId, keeperId);
      assert.equal(line.systemQty, 6);
      assert.equal(line.countedQty, line.countId === 'full' ? 6 : null);
    }
    assert.equal((await f.ActivityLog.findOne()).metadata.mergedCounts.length, 2);
  } finally {
    await f.close();
  }
});
test('a lost Mongo acknowledgement restores the affected lines', async () => {
  const registry = mongoFixture();
  const f = await fixture(registry);
  try {
    const plan = await f.service.preview({ keeperId, sourceId });
    const collection = registry[1].collection;
    const write = collection.updateOne;
    collection.updateOne = async (...args) => {
      collection.updateOne = write;
      await write(...args);
      throw new Error('Lost acknowledgement');
    };
    await assert.rejects(f.service.merge(choices(plan), 'merger'), /Lost acknowledgement/);
    assert.equal(registry[1].doc.items[1].productId, sourceId);
    assert.equal(registry[0].doc.items[0].parentProductId, sourceId);
    assert.equal(await f.Product.count(), 2);
  } finally {
    await f.close();
  }
});

test('issued documents, receipts and partial dispatches retain their original line details', async () => {
  const f = await fixture();
  try {
    const { remainingLines } = require('../modules/orders/dispatch-document');
    const { gatePassItems } = require('../modules/orders/gate-pass-data');
    const models = [f.sequelize, DataTypes];
    const Invoice = require('../modules/invoices/models/invoice.model')(...models);
    const Dispatch = require('../modules/orders/models/order_dispatch.model')(...models);
    const Challan = require('../modules/orders/models/delivery-challan.model')(...models);
    const { GoodsReceipt, GoodsReceiptItem } = require('../modules/stock/models/stock.models')(
      ...models,
    );
    await f.sequelize.sync();
    const products = [
      { productId: keeperId, quantity: 5 },
      { productId: sourceId, quantity: 4 },
    ];
    const items = remainingLines(products, []).map((line, i) => ({
      productId: line.productId,
      sourceLineKey: line.sourceLineKey,
      quantity: i + 1,
    }));
    const dispatch = await Dispatch.create({
      orderNo: 'O-1',
      dispatchNumber: 1,
      dispatchedBy: '33333333-3333-4333-8333-333333333333',
      items,
      documentSnapshot: {
        items,
        quotation: { products },
        productInfo: {
          [keeperId]: { unit: 'pcs' },
          [sourceId]: { unit: 'box', image: 'saved.png' },
        },
        stockBy: { [keeperId]: { available: 7 }, [sourceId]: { available: 9 } },
      },
    });
    const invoice = await Invoice.create({
      invoiceNo: 'INV-1',
      orderId: 'order',
      financialYear: '26-27',
      invoiceDate: '2026-12-16',
      lines: [{ productId: sourceId, qty: 2, rate: 50, tax: 18 }],
      total: 118,
    });
    const challan = await Challan.create({
      dispatchId: dispatch.id,
      challanNo: 'DC-1',
      document: { lines: [{ productId: sourceId, name: 'Original', quantity: 2 }] },
    });
    await GoodsReceipt.create({ id: 'receipt', grnNo: 'GRN-1', warehouseId: 'main' });
    const receipt = await GoodsReceiptItem.create({
      productId: sourceId,
      grnId: 'receipt',
      quantity: 9,
      damaged: 1,
    });
    const plan = await f.service.preview({ keeperId, sourceId });
    for (const model of [Invoice, Dispatch, Challan, GoodsReceiptItem])
      assert.ok(plan.references.some((ref) => ref.model === model.name));
    await f.service.merge(choices(plan), 'merger');
    await dispatch.reload();
    const snapshot = dispatch.documentSnapshot;
    assert.deepEqual(
      gatePassItems(dispatch, snapshot).map((line) => line.unit),
      ['pcs', 'box'],
    );
    const key = snapshot.items[1].snapshotInfoKey;
    assert.equal(snapshot.productInfo[key].image, 'saved.png');
    assert.equal(snapshot.stockBy[key].available, 9);
    assert.equal(dispatch.items[1].sourceLineKey, keeperId + ':main:1');
    assert.deepEqual(
      remainingLines(snapshot.quotation.products, [dispatch]).map((line) => line.remaining),
      [4, 2],
    );
    assert.deepEqual((await invoice.reload()).lines, [
      { productId: keeperId, qty: 2, rate: 50, tax: 18 },
    ]);
    assert.equal(Number(invoice.total), 118);
    assert.deepEqual((await challan.reload()).document.lines, [
      { productId: keeperId, name: 'Original', quantity: 2 },
    ]);
    assert.equal((await receipt.reload()).productId, keeperId);
    assert.equal(receipt.quantity, 9);
    assert.equal(receipt.damaged, 1);
  } finally {
    await f.close();
  }
});

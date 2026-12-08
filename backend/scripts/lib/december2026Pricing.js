const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { BRAND_ID: american, COMPANY_CODE_KEY } = require('../reconcileAmProducts');
const { KEYS } = require('../updateBrandPricing');

const grohe = 'd642a7f4-9bb9-4d91-bcf3-fd63b438b85e';
const premium = '13847c2c-3c91-4bb2-a130-f94928658237';
const extras = '39fd411d-7c06-11f0-9e84-52540021303b';
const payloadPath = path.join(__dirname, '../json-outputs/grohe_american_dec2026.json');
const backupDirectory = path.join(__dirname, '../../storage/operations/grohe-american-dec2026');
const clean = (value) =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
const exact = (value) => clean(value).toUpperCase();
const folded = (value) => exact(value).replace(/O/g, '0').replace(/[\s-]/g, '');
const nameKey = (value) => exact(value).replace(/[^A-Z0-9]/g, '');
const price = (value) => {
  const amount = clean(value).replace(/^₹\s*/, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(amount) || !Number.isFinite(Number(amount))) {
    throw new Error(`Invalid price: ${value}`);
  }
  return Number(amount);
};
const metaOf = (product) =>
  (typeof product.meta === 'string' ? JSON.parse(product.meta) : product.meta) ?? {};
const currentPrice = (product) => metaOf(product)[KEYS.price] ?? null;
const codeAliases = (product) => {
  const meta = metaOf(product);
  return [
    meta[COMPANY_CODE_KEY],
    meta.companyCode,
    meta.company_code,
    meta.companycode,
    product.product_code,
  ]
    .map(exact)
    .filter(Boolean);
};

function workbookRows(filename) {
  const xlsx = require('xlsx');
  const workbook = xlsx.readFile(filename);
  const cells = xlsx.utils.sheet_to_json(workbook.Sheets.Sheet1, { header: 1, blankrows: true });
  if (
    cells[0]?.slice(2, 6).map(exact).join('|') !==
    "COMPANY CODE|PRODUCT NAME|OLD PRICE (W.E.F 1ST JUN'26)|NEW PRICE (W.E.F 1ST DEC'26)"
  ) {
    throw new Error('Unexpected December price-sheet headers');
  }
  const rows = [];
  let prefix = '';
  for (const [index, cell] of cells.entries()) {
    if (!index || !cell.some((value) => clean(value))) continue;
    const [category, subcategory, rawCode, name, oldPrice, newPrice] = cell;
    if (
      !clean(rawCode) &&
      clean(name) &&
      ![category, subcategory, oldPrice, newPrice].some(clean) &&
      !prefix
    ) {
      prefix = clean(name);
      continue;
    }
    if (![category, subcategory, rawCode, name].every(clean))
      throw new Error(`Incomplete workbook row ${index + 1}`);
    rows.push({
      row: index + 1,
      companyCode: exact(rawCode),
      name: clean(`${prefix} ${name}`),
      category: clean(category),
      subcategory: clean(subcategory),
      oldPrice: price(oldPrice),
      newPrice: price(newPrice),
      // Rows 2–200 are the GROHE catalogue. The American Standard section starts at row 201.
      brandId: index < 200 ? grohe : american,
    });
    prefix = '';
  }
  if (prefix) throw new Error('Unpaired product name continuation');
  return rows;
}

function indexProducts(products) {
  const index = new Map();
  for (const product of products) {
    for (const key of new Set(codeAliases(product).map(folded))) {
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(product);
    }
  }
  return index;
}

function candidatesFor(row, index) {
  return index.get(folded(row.companyCode)) ?? [];
}

function planRows(rows, products) {
  const index = indexProducts(products);
  const sourceCodes = new Set();
  const internalCodes = new Set(products.map((p) => exact(p.product_code)));
  const targets = new Set();
  const validBrands = (row) =>
    row.brandId === grohe ? [grohe, premium, extras, null] : [american, extras, null];
  return rows.map((row) => {
    const key = folded(row.companyCode);
    if (!key || sourceCodes.has(key))
      throw new Error(`Duplicate or missing source identity at row ${row.row}`);
    sourceCodes.add(key);
    const all = candidatesFor(row, index);
    const candidates = all.filter((p) => validBrands(row).includes(p.brandId));
    const byPrice = candidates.filter(
      (p) => currentPrice(p) !== null && Number(currentPrice(p)) === row.oldPrice,
    );
    const sameName = (p) => nameKey(p.name) === nameKey(row.name);
    const ranked = [
      byPrice.filter(sameName),
      byPrice,
      candidates.filter(sameName),
      candidates,
    ].find((group) => group.length);
    const snapshot = (p) => ({
      productId: p.productId,
      productCode: p.product_code,
      brandId: p.brandId,
      companyCodes: codeAliases(p),
      name: p.name,
      dbPrice: currentPrice(p),
    });
    const update = (match, matchedCode = row.companyCode) => {
      if (targets.has(match.productId))
        throw new Error(`Product matched by multiple rows: ${match.productId}`);
      targets.add(match.productId);
      return {
        ...row,
        action: 'update',
        match: snapshot(match),
        matchedCode,
        candidateIds: candidatesFor({ companyCode: matchedCode }, index)
          .map((p) => p.productId)
          .sort(),
      };
    };
    if (ranked?.length === 1 && (candidates.length === 1 || byPrice.includes(ranked[0]))) {
      return update(ranked[0]);
    }
    if (all.length) {
      return {
        ...row,
        action: 'review',
        reason: 'Ambiguous company code',
        candidates: all.map(snapshot),
      };
    }
    const similar = products.filter(
      (p) =>
        validBrands(row).includes(p.brandId) &&
        sameName(p) &&
        Number(currentPrice(p)) === row.oldPrice &&
        codeAliases(p).some((code) => oneEditApart(folded(code), key)),
    );
    if (similar.length) {
      // Apply the recurring S/5 and B/8 conversion errors only with a unique
      // company-code candidate, matching name and matching old price.
      const ocrKey = (code) => folded(code).replace(/S/g, '5').replace(/B/g, '8');
      const corrected =
        similar.length === 1 &&
        codeAliases(similar[0]).find((code) => ocrKey(code) === ocrKey(row.companyCode));
      if (corrected && candidatesFor({ companyCode: corrected }, index).length === 1) {
        return update(similar[0], corrected);
      }
      return {
        ...row,
        action: 'review',
        reason: 'Possible additional conversion error',
        candidates: similar.map(snapshot),
      };
    }
    const stem = `E${row.brandId === grohe ? 'GRGR' : 'AMAM'}${key}`;
    let productCode = stem;
    for (let suffix = 2; internalCodes.has(productCode); suffix++)
      productCode = `${stem}-${suffix}`;
    internalCodes.add(productCode);
    const parents = new Set(
      products
        .filter((p) => p.brandId === row.brandId)
        .map((p) => p.brand_parentcategoriesId)
        .filter(Boolean),
    );
    return {
      ...row,
      action: 'insert',
      productId: randomUUID(),
      productCode,
      parentId: parents.size === 1 ? [...parents][0] : null,
    };
  });
}

function oneEditApart(a, b) {
  if (a.length > b.length) return oneEditApart(b, a);
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + (a.length === b.length ? 1 : 0)) === b.slice(i + 1);
}

async function seed(queryInterface, { dryRun = false, rows } = {}) {
  rows ??= JSON.parse(await fs.readFile(payloadPath, 'utf8'));
  const sequelize = queryInterface.sequelize;
  return sequelize.transaction(async (transaction) => {
    const options = { transaction };
    const [products] = await sequelize.query(
      `SELECT * FROM products${dryRun ? '' : ' FOR UPDATE'}`,
      options,
    );
    const index = indexProducts(products);
    const byId = new Map(products.map((p) => [p.productId, p]));
    const internalCodes = new Set(products.map((p) => exact(p.product_code)));
    const result = { updated: 0, inserted: 0, unchanged: 0, review: 0 };
    const updates = [];
    const inserts = [];
    const now = new Date();
    for (const row of rows) {
      if (row.action === 'review') {
        result.review++;
        continue;
      }
      const newPrice = price(row.newPrice);
      const candidates = candidatesFor({ companyCode: row.matchedCode ?? row.companyCode }, index);
      if (row.action === 'update') {
        const product = byId.get(row.match.productId);
        if (
          !product ||
          product.product_code !== row.match.productCode ||
          product.brandId !== row.match.brandId ||
          JSON.stringify(candidates.map((p) => p.productId).sort()) !==
            JSON.stringify(row.candidateIds) ||
          (folded(row.companyCode) !== folded(row.matchedCode) && candidatesFor(row, index).length)
        ) {
          throw new Error(`Product identity changed for workbook row ${row.row}`);
        }
        if (Number(currentPrice(product)) === newPrice && currentPrice(product) !== null) {
          result.unchanged++;
          continue;
        }
        if (currentPrice(product) !== row.match.dbPrice)
          throw new Error(`Price changed since reconciliation for row ${row.row}`);
        updates.push({ product, newPrice });
      } else if (row.action === 'insert') {
        const product = byId.get(row.productId);
        if (
          product &&
          candidates.length === 1 &&
          candidates[0] === product &&
          product.product_code === row.productCode &&
          product.brandId === row.brandId &&
          Number(currentPrice(product)) === newPrice
        ) {
          result.unchanged++;
          continue;
        }
        if (product || candidates.length || internalCodes.has(exact(row.productCode))) {
          throw new Error(`New product conflicts with the database at row ${row.row}`);
        }
        internalCodes.add(exact(row.productCode));
        inserts.push({
          productId: row.productId,
          product_code: row.productCode,
          name: row.name,
          brandId: row.brandId,
          brand_parentcategoriesId: row.parentId,
          quantity: 0,
          isMaster: false,
          alert_quantity: 1,
          images: '[]',
          isFeatured: false,
          status: 'active',
          meta: JSON.stringify({ [COMPANY_CODE_KEY]: row.companyCode, [KEYS.price]: newPrice }),
          createdAt: now,
          updatedAt: now,
        });
      } else {
        throw new Error(`Unknown action for workbook row ${row.row}`);
      }
    }
    result.updated = updates.length;
    result.inserted = inserts.length;
    if (dryRun || (!updates.length && !inserts.length)) return result;

    await fs.mkdir(backupDirectory, { recursive: true });
    const backupPath = path.join(backupDirectory, `products-before-seed-${randomUUID()}.json`);
    const backup = JSON.stringify(products, null, 2);
    await fs.writeFile(backupPath, backup, { flag: 'wx', flush: true });
    if ((await fs.readFile(backupPath, 'utf8')) !== backup)
      throw new Error('Product backup verification failed');
    console.log(`Verified backup of ${products.length} products at ${backupPath}`);

    const generator = queryInterface.queryGenerator;
    const edits = updates.map(({ product, newPrice }) => ({
      productId: product.productId,
      meta: JSON.stringify({ ...metaOf(product), [KEYS.price]: newPrice }),
    }));
    for (let offset = 0; offset < edits.length; offset += 100) {
      const batch = edits.slice(offset, offset + 100);
      const cases = batch.map(
        (p) => `WHEN ${generator.escape(p.productId)} THEN ${generator.escape(p.meta)}`,
      );
      await sequelize.query(
        `UPDATE products SET meta = CASE productId ${cases.join(' ')} ELSE meta END, updatedAt = :now WHERE productId IN (:ids)`,
        { ...options, replacements: { now, ids: batch.map((p) => p.productId) } },
      );
    }
    if (inserts.length) await queryInterface.bulkInsert('products', inserts, options);
    return result;
  });
}

module.exports = {
  workbookRows, planRows, payloadPath, seed, codeAliases, currentPrice,
  exact, folded, indexProducts, candidatesFor, grohe, american, premium, extras,
};

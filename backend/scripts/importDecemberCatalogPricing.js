const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const xlsx = require('xlsx');
const {
  seed, codeAliases, currentPrice, exact, folded, indexProducts, candidatesFor,
  grohe, american, premium, extras,
} = require('./lib/december2026Pricing');

const catalogs = [
  { source: 'grohe_dec2026_pricing.xlsx', brandId: grohe, brands: [grohe, premium, extras, null] },
  { source: 'american_standard_dec2026_pricing.xlsx', brandId: american, brands: [american, extras, null] },
];
const output = path.join(__dirname, 'json-outputs', 'december-2026-catalog-pricing');

function readCatalog({ source, brandId }) {
  const workbook = xlsx.readFile(path.join(__dirname, 'data', source));
  return workbook.SheetNames.filter((sheet) => sheet !== 'About').flatMap((sheet) => {
    const [headers, ...rows] = xlsx.utils.sheet_to_json(workbook.Sheets[sheet], { header: 1 });
    const code = headers.indexOf('Product Code');
    const name = headers.indexOf('Product Name');
    const price = headers.indexOf('MRP (₹)');
    if ([code, name, price].includes(-1)) throw new Error(`Unexpected columns in ${source}/${sheet}`);
    return rows.flatMap((cells, offset) => {
      if (!cells.some((cell) => cell != null && cell !== '')) return [];
      return [{
        source, sheet, row: offset + 2, brandId, companyCode: exact(cells[code]),
        name: String(cells[name] ?? '').trim(),
        newPrice: cells[price] ?? null,
        details: Object.fromEntries(headers.flatMap((header, index) =>
          [code, name, price].includes(index) ? [] : [[header, cells[index] ?? null]],
        )),
      }];
    });
  });
}

function snapshot(product) {
  return {
    productId: product.productId, productCode: product.product_code, brandId: product.brandId,
    companyCodes: codeAliases(product), name: product.name, dbPrice: currentPrice(product),
  };
}

async function prepare(backupPath) {
  const products = JSON.parse(await fs.readFile(backupPath, 'utf8'));
  if (!Array.isArray(products) || !products.length) throw new Error('Product backup is empty');
  const index = indexProducts(products);
  const internalCodes = new Set(products.map((product) => exact(product.product_code)));
  const result = { extracted: [], updated_existing_products: [], new_products: [], needs_review: [] };
  const targets = new Map();
  for (const catalog of catalogs) {
    const rows = readCatalog(catalog);
    result.extracted.push(...rows);
    const grouped = new Map();
    for (const row of rows) {
      if (!row.companyCode || !row.name || typeof row.newPrice !== 'number' ||
          !Number.isFinite(row.newPrice) || row.newPrice <= 0) {
        result.needs_review.push({ reason: 'Missing or invalid product data', rows: [row] });
        continue;
      }
      if (!grouped.has(row.companyCode)) grouped.set(row.companyCode, []);
      grouped.get(row.companyCode).push(row);
    }
    for (const duplicates of grouped.values()) {
      const [row] = duplicates;
      if (new Set(duplicates.map((entry) => entry.newPrice)).size > 1) {
        result.needs_review.push({ reason: 'Conflicting catalogue prices', rows: duplicates });
        continue;
      }
      const candidates = candidatesFor(row, index);
      const matches = candidates.filter((product) =>
        catalog.brands.includes(product.brandId) && codeAliases(product).includes(row.companyCode),
      );
      if (!candidates.length) {
        const key = folded(row.companyCode);
        const stem = `E${row.brandId === grohe ? 'GRGR' : 'AMAM'}${key}`;
        let productCode = stem;
        for (let suffix = 2; internalCodes.has(productCode); suffix++) productCode = `${stem}-${suffix}`;
        internalCodes.add(productCode);
        const parents = new Set(products.filter((p) => p.brandId === row.brandId)
          .map((p) => p.brand_parentcategoriesId).filter(Boolean));
        const hash = createHash('sha256').update(`${row.brandId}:${row.companyCode}`).digest('hex');
        const productId = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
        result.new_products.push({
          ...row, action: 'insert', productCode, productId,
          parentId: parents.size === 1 ? [...parents][0] : null,
        });
      } else if (matches.length === 1) {
        const [product] = matches;
        const update = {
          ...row, action: 'update', matchedCode: row.companyCode, match: snapshot(product),
          candidateIds: candidates.map(({ productId }) => productId).sort(),
        };
        if (!targets.has(product.productId)) targets.set(product.productId, []);
        targets.get(product.productId).push(update);
      } else {
        result.needs_review.push({
          reason: 'Ambiguous company code, near match, or unexpected brand', rows: duplicates,
          candidates: candidates.map(snapshot),
        });
      }
    }
  }
  for (const updates of targets.values()) {
    if (updates.length === 1) result.updated_existing_products.push(updates[0]);
    else result.needs_review.push({ reason: 'Multiple catalogue codes match one product', rows: updates });
  }
  await fs.mkdir(output, { recursive: true });
  for (const [name, rows] of Object.entries(result)) {
    await fs.writeFile(path.join(output, `${name}.json`), JSON.stringify(rows, null, 2) + '\n');
  }
  console.log(Object.fromEntries(Object.entries(result).map(([name, rows]) => [name, rows.length])));
}

async function run() {
  const [mode, backupPath] = process.argv.slice(2);
  if (mode === 'prepare' && backupPath) return prepare(backupPath);
  const inserting = mode === 'insert-new' || mode === 'verify-new';
  if (!inserting && mode !== 'apply' && mode !== 'verify') {
    throw new Error('Use prepare <backup>, apply, verify, insert-new, or verify-new');
  }
  const file = inserting ? 'new_products.json' : 'updated_existing_products.json';
  const rows = JSON.parse(await fs.readFile(path.join(output, file), 'utf8'));
  const action = inserting ? 'insert' : 'update';
  if (!rows.length || rows.some((row) => row.action !== action)) throw new Error(`Expected an ${action} payload`);
  if (inserting && new Set(rows.map((row) => folded(row.companyCode))).size !== rows.length) {
    throw new Error('New catalogue products contain overlapping company codes');
  }
  const dryRun = mode.startsWith('verify');
  const sequelize = require('../config/database');
  try {
    const result = await seed(sequelize.getQueryInterface(), { rows, dryRun });
    console.log(result);
    if (dryRun && (result.updated || result.inserted)) throw new Error('Some catalogue changes are missing from the database');
  } finally {
    await sequelize.close();
  }
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

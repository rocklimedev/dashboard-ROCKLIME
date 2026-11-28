const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const XLSX = require('xlsx');
const { productCompanyCode } = require('../lib/productCompanyCode');

const BRAND_ID = 'acbe7061-9b76-47d1-a509-e4b1f982a36f';
const WORKBOOK = path.join(__dirname, 'data', 'embark 04.xlsx');
const normalizeCode = (code) => code.trim().toUpperCase();

function readItemCodes(filename) {
  const workbook = XLSX.readFile(filename);
  const items = [];
  const blankCodeRows = [];
  let foundHeader = false;

  for (const sheet of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheet];
    if (!worksheet['!ref']) continue;
    const range = XLSX.utils.decode_range(worksheet['!ref']);
    const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false, blankrows: true });
    const header = rows.findIndex((row) => row.some((cell) => cell.trim() === 'ItemCode#'));
    if (header === -1) continue;
    foundHeader = true;
    const column = rows[header].findIndex((cell) => cell.trim() === 'ItemCode#');

    for (let index = header + 1; index < rows.length; index++) {
      const row = rows[index];
      if (!row.some((cell) => cell.trim())) continue;
      const location = { sheet, row: range.s.r + index + 1 };
      const itemCode = row[column]?.trim();
      if (itemCode) items.push({ ...location, itemCode });
      else blankCodeRows.push(location);
    }
  }

  if (!foundHeader) throw new Error('Workbook has no ItemCode# header.');
  if (!items.length) throw new Error('Workbook has no populated ItemCode# values.');
  return { items, blankCodeRows };
}

function compareProducts(products, productMetas, { items, blankCodeRows }) {
  const brandProducts = products.filter((product) => product.brandId === BRAND_ID);
  const byCode = new Map();
  let brandProductsWithoutCompanyCode = 0;
  for (const product of brandProducts) {
    const companyCode = productCompanyCode(product, productMetas);
    if (!companyCode) {
      brandProductsWithoutCompanyCode++;
      continue;
    }
    const code = normalizeCode(companyCode);
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code).push({
      productId: product.productId,
      productCode: product.product_code,
      name: product.name,
      companyCode,
    });
  }

  const rows = items.map((item) => ({
    ...item,
    matches: byCode.get(normalizeCode(item.itemCode)) || [],
  }));
  const missing = rows.filter((item) => item.matches.length === 0);
  const multipleMatches = rows.filter((item) => item.matches.length > 1);
  const summary = {
    brandId: BRAND_ID,
    backedUpProducts: products.length,
    brandProducts: brandProducts.length,
    brandProductsWithoutCompanyCode,
    excelItemRows: rows.length,
    uniqueExcelCodes: new Set(rows.map((item) => normalizeCode(item.itemCode))).size,
    matchedRows: rows.length - missing.length,
    missingRows: missing.length,
    rowsWithMultipleMatches: multipleMatches.length,
    rowsWithoutItemCode: blankCodeRows.length,
    allProductsFound: missing.length === 0 && blankCodeRows.length === 0,
  };
  return { summary, missing, multipleMatches, blankCodeRows, rows };
}

async function main() {
  const workbook = path.resolve(process.argv[2] || WORKBOOK);
  const outputRoot = path.join(__dirname, '..', 'storage', 'operations', 'embark-product-check');
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const { Product, ProductMeta, sequelize } = require('../models');
  let snapshot;
  try {
    snapshot = await sequelize.transaction(
      { isolationLevel: 'REPEATABLE READ', readOnly: true },
      async (transaction) => ({
        products: await Product.findAll({ raw: true, transaction }),
        productMetas: await ProductMeta.findAll({ raw: true, transaction }),
      }),
    );
  } finally {
    await sequelize.close();
  }

  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`;
  const output = path.join(outputRoot, runId);
  await fs.mkdir(output, { recursive: true });
  const backupPath = path.join(output, 'products-backup.json');
  await fs.writeFile(backupPath, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' });
  console.log(`Backed up ${snapshot.products.length} products to ${backupPath}`);

  const report = compareProducts(snapshot.products, snapshot.productMetas, readItemCodes(workbook));
  const reportPath = path.join(output, 'report.json');
  await fs.writeFile(reportPath, JSON.stringify({ workbook, ...report }, null, 2) + '\n', {
    flag: 'wx',
  });
  console.log(JSON.stringify({ ...report.summary, reportPath }, null, 2));
  if (!report.summary.allProductsFound) process.exitCode = 2;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Embark product check failed: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { readItemCodes, compareProducts };

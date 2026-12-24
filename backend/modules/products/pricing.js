const { createHmac } = require('node:crypto');
const { productCompanyCode } = require('../../lib/productCompanyCode');
const PRICE = '9ba862ef-f993-4873-95ef-1fef10036aa5';
const normalize = (value) =>
  String(value ?? '')
    .trim()
    .toUpperCase();
function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
function amount(value) {
  const raw = String(value ?? '')
    .trim()
    .replace(/^(₹|INR)\s*/i, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(raw)) return null;
  const n = Number(raw.replaceAll(',', ''));
  return n > 0 && n <= 999999999999.99 ? n : null;
}
function metadata(p) {
  let m = p.meta;
  if (typeof m === 'string') m = JSON.parse(m);
  return m ?? {};
}
async function pricing(db, body, userId, commit) {
  const { rows, by, token, confirmed } = body;
  if (
    !['product', 'company'].includes(by) ||
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 5000 ||
    rows.some(
      (r) =>
        typeof r?.code !== 'string' ||
        r.code.length > 255 ||
        typeof r.price !== 'string' ||
        r.price.length > 64,
    )
  )
    fail('Provide 1–5,000 rows with a code and price.');
  if (commit && (!token || confirmed !== true)) fail('Review and confirm the changes first.');
  const codes = rows.map((r) => normalize(r.code));
  const wanted = new Set(codes);
  const defs = await db.ProductMeta.findAll({ attributes: ['id', 'slug', 'title'], raw: true });
  const priceKeys = new Set([
    PRICE,
    'sellingPrice',
    'selling_price',
    ...defs
      .filter((d) =>
        [d.slug, d.title].some((v) => normalize(v).replace(/[ _-]/g, '') === 'SELLINGPRICE'),
      )
      .map((d) => d.id),
  ]);
  const keyOf = (p) => normalize(by === 'company' ? productCompanyCode(p, defs) : p.product_code);
  const options = {
    attributes: ['productId', 'product_code', 'name', 'meta'],
    order: [['productId', 'ASC']],
  };
  if (by === 'product') options.where = { product_code: [...wanted] };
  async function run(transaction) {
    const matches = new Map();
    const products = await db.Product.findAll({
      ...options,
      transaction,
      ...(transaction && by === 'product' ? { lock: true } : {}),
    });
    for (const p of products) {
      const k = keyOf(p);
      if (k && wanted.has(k)) matches.set(k, matches.has(k) ? null : p);
    }
    if (transaction && by === 'company') {
      const ids = [...matches.values()].filter(Boolean).map((p) => p.productId);
      const locked = await db.Product.findAll({
        ...options,
        where: { productId: ids },
        transaction,
        lock: true,
      });
      matches.clear();
      for (const p of locked) matches.set(keyOf(p), p);
    }
    const seen = new Set(),
      duplicates = new Set();
    for (const code of codes) {
      if (seen.has(code)) duplicates.add(code);
      seen.add(code);
    }
    const changes = [];
    const review = rows.map(({ price }, i) => {
      const code = codes[i],
        p = matches.get(code),
        next = amount(price);
      const row = { code, next };
      if (!code) return { ...row, error: 'Missing code' };
      if (duplicates.has(code)) return { ...row, error: 'Duplicate code' };
      if (!p)
        return {
          ...row,
          error: p === null ? 'Multiple products match. Use ERP codes.' : 'Product not found',
        };
      const meta = metadata(p);
      if (typeof meta !== 'object' || Array.isArray(meta))
        return { ...row, error: 'Invalid product metadata' };
      const keys = [...priceKeys].filter((k) => Object.hasOwn(meta, k));
      const old = meta[keys[0]] ?? null;
      Object.assign(row, {
        id: p.productId,
        name: p.name,
        productCode: p.product_code,
        old: String(old ?? ''),
      });
      if (
        keys.some(
          (k) =>
            (typeof meta[k] === 'object' && meta[k] !== null) || String(meta[k] ?? '') !== row.old,
        )
      )
        return { ...row, error: 'Check conflicting price fields' };
      if (next === null) return { ...row, error: 'Enter a positive price with up to two decimals' };
      row.changed = amount(old) !== next;
      if (row.changed)
        changes.push({
          p,
          meta: { ...meta, ...Object.fromEntries([...keys, PRICE].map((k) => [k, next])) },
        });
      return row;
    });
    const valid = !review.some((r) => r.error) && changes.length > 0;
    const signature = valid
      ? createHmac('sha256', process.env.JWT_SECRET)
          .update(JSON.stringify(['pricing-v1', userId, by, review]))
          .digest('hex')
      : null;
    if (!commit) return { review, count: changes.length, token: signature };
    if (!valid || signature !== token)
      fail('Products or prices changed. Preview again before updating.', 409);
    for (const { p, meta } of changes) await p.update({ meta }, { fields: ['meta'], transaction });
    return { count: changes.length };
  }
  return commit ? db.sequelize.transaction(run) : run();
}
module.exports = { pricing, amount };

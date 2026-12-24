const { createHmac } = require('node:crypto');
const { productCompanyCode, COMPANY_CODE_ID } = require('../../lib/productCompanyCode');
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
  if (typeof m === 'string') {
    try {
      m = JSON.parse(m);
    } catch {
      return null;
    }
  }
  return m ?? {};
}
async function pricing(db, body, userId, commit, allowCreate = false) {
  const { rows, by, token, confirmed } = body;
  if (
    !['product', 'company', 'mixed'].includes(by) ||
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 5000 ||
    rows.some(
      (r) =>
        (by === 'mixed' && !['product', 'company'].includes(r?.by)) ||
        typeof r?.code !== 'string' ||
        r.code.length > 255 ||
        typeof r.price !== 'string' ||
        r.price.length > 64,
    )
  )
    fail('Provide 1–5,000 rows with a code and price.');
  if (commit && (!token || confirmed !== true)) fail('Review and confirm the changes first.');
  const selected = body.createRows ?? [];
  if (
    !Array.isArray(selected) ||
    selected.length > rows.length ||
    new Set(selected).size !== selected.length ||
    selected.some((i) => !Number.isInteger(i) || i < 0 || i >= rows.length)
  )
    fail('Invalid product selection');
  if (selected.length && !allowCreate) fail('Product creation permission required', 403);
  const codes = rows.map((r) => normalize(r.code));
  const frequencies = new Map();
  for (const code of codes) frequencies.set(code, (frequencies.get(code) || 0) + 1);
  const modes = rows.map((r) => (by === 'mixed' ? r.by : by));
  const methods = [...new Set(modes)];
  const matchKeys = codes.map((code, i) => modes[i] + ':' + code);
  const wanted = new Set(matchKeys);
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
  const keyOf = (p, mode) =>
    mode + ':' + normalize(mode === 'company' ? productCompanyCode(p, defs) : p.product_code);
  const options = {
    attributes: ['productId', 'product_code', 'name', 'meta'],
    order: [['productId', 'ASC']],
  };
  if (by === 'product') options.where = { product_code: [...new Set(codes)] };
  async function run(transaction) {
    const matches = new Map();
    const products = await db.Product.findAll({
      ...options,
      transaction,
      ...(transaction && by === 'product' ? { lock: true } : {}),
    });
    const existingCodes = new Set(products.map((p) => normalize(p.product_code)));
    for (const p of products) {
      for (const mode of methods) {
        const k = keyOf(p, mode);
        if (wanted.has(k)) matches.set(k, matches.has(k) ? null : p);
      }
    }
    if (transaction && by !== 'product') {
      const ids = [...matches.values()].filter(Boolean).map((p) => p.productId);
      const locked = await db.Product.findAll({
        ...options,
        where: { productId: ids },
        transaction,
        lock: true,
      });
      // Keep ambiguous codes marked as skipped when refreshing locked products.
      const current = new Map(locked.map((p) => [p.productId, p]));
      for (const [code, product] of matches) {
        if (!product) continue;
        const fresh = current.get(product.productId);
        if (!fresh || keyOf(fresh, code.split(':')[0]) !== code)
          fail('Product codes changed. Preview again.', 409);
        matches.set(code, fresh);
      }
    }
    const seen = new Set(),
      duplicates = new Set();
    // An ERP code and a company code can point to the same product on different tabs.
    const targets = matchKeys.map((key) => matches.get(key)?.productId);
    for (const code of targets) {
      if (!code) continue;
      if (seen.has(code)) duplicates.add(code);
      seen.add(code);
    }
    const changes = [];
    const review = rows.map(({ price }, i) => {
      const code = codes[i],
        p = matches.get(matchKeys[i]),
        next = amount(price);
      const row = { code, next, by: modes[i] };
      if (!code) return { ...row, error: 'Missing code' };
      if (duplicates.has(targets[i]))
        return { ...row, error: 'Duplicate product across selected rows' };
      if (p === undefined && allowCreate) {
        if (next === null) return { ...row, error: 'Missing product needs a valid positive price' };
        if (frequencies.get(code) > 1)
          return { ...row, error: 'Repeated code across selected rows' };
        if (existingCodes.has(code)) return { ...row, error: 'ERP code already assigned' };
        const name = typeof rows[i].name === 'string' ? rows[i].name.trim() : '';
        if (name.length > 255 || code.length > 255)
          return { ...row, error: 'Name or code exceeds 255 characters' };
        return {
          ...row,
          canCreate: true,
          productCode: code,
          name: name || code,
          error: 'Product not found',
        };
      }
      if (!p)
        return {
          ...row,
          error: p === null ? 'Multiple products match. Use ERP codes.' : 'Product not found',
        };
      const meta = metadata(p);
      if (!meta || typeof meta !== 'object' || Array.isArray(meta))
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
    const valid = changes.length > 0 || review.some((r) => r.canCreate);
    const signature = valid
      ? createHmac('sha256', process.env.JWT_SECRET)
          .update(JSON.stringify(['pricing-v2', userId, by, review]))
          .digest('hex')
      : null;
    if (!commit) return { review, count: changes.length, token: signature };
    if (!valid || signature !== token)
      fail('Products or prices changed. Preview again before updating.', 409);
    if (selected.some((i) => !review[i].canCreate))
      fail('Only eligible missing products can be added');
    if (!changes.length && !selected.length) fail('Select at least one missing product');
    for (const i of selected) {
      const { productCode, name, next, by: method } = review[i];
      const meta = { [PRICE]: next };
      if (method === 'company') meta[COMPANY_CODE_ID] = productCode;
      try {
        await db.Product.create(
          { product_code: productCode, name, meta, quantity: 0, status: 'out_of_stock' },
          { transaction },
        );
      } catch (err) {
        if (err.name === 'SequelizeUniqueConstraintError')
          fail('Product code already exists. Preview again.', 409);
        throw err;
      }
    }
    for (const { p, meta } of changes) await p.update({ meta }, { fields: ['meta'], transaction });
    return {
      count: changes.length,
      created: selected.length,
      skipped: review.filter((r) => r.error).length - selected.length,
    };
  }
  return commit ? db.sequelize.transaction(run) : run();
}
module.exports = { pricing, amount };

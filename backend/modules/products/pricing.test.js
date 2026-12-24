const test = require('node:test');
const assert = require('node:assert/strict');
const { pricing, amount } = require('./pricing');
process.env.JWT_SECRET = 'pricing-unit-test';
function fixture() {
  const transaction = {};
  const product = {
    productId: '1',
    product_code: 'A',
    name: 'Tap',
    meta: { sellingPrice: 10, companyCode: '001', other: true },
    async update({ meta }, opts) {
      assert.equal(opts.transaction, transaction);
      assert.deepEqual(opts.fields, ['meta']);
      this.meta = meta;
    },
  };
  const products = [product];
  const db = {
    ProductMeta: { findAll: async () => [] },
    Product: { findAll: async () => products },
    sequelize: { transaction: (fn) => fn(transaction) },
  };
  const body = { by: 'product', rows: [{ code: 'A', price: '25.50' }] };
  return {
    product,
    products,
    body,
    run: (data = body, commit = false, user = 'u') => pricing(db, data, user, commit),
  };
}
test('preview only, confirm and preserve unrelated fields', async () => {
  const { body, run, product } = fixture();
  const { token, count } = await run();
  assert.equal(count, 1);
  assert.equal(product.meta.sellingPrice, 10);
  await assert.rejects(run({ ...body, token }, true), /confirm/);
  const request = { ...body, token, confirmed: true };
  await assert.rejects(run(request, true, 'another'), /changed/);
  await run(request, true);
  assert.equal(product.meta.sellingPrice, 25.5);
  assert.equal(product.meta.other, true);
  assert.equal((await run()).token, null);
  await assert.rejects(run(request, true), /changed/);
});
test('stale or altered reviews cannot write', async () => {
  const { body, product, run } = fixture();
  const { token } = await run();
  const request = { ...body, token, confirmed: true };
  await assert.rejects(run({ ...request, rows: [{ code: 'A', price: '30' }] }, true), /changed/);
  product.meta.sellingPrice = 20;
  await assert.rejects(run(request, true), /changed/);
  assert.equal(product.meta.sellingPrice, 20);
});
test('invalid, duplicate and unmatched rows block entire submission', async () => {
  const { body, run } = fixture();
  for (const code of ['a', 'missing', '']) {
    const result = await run({ ...body, rows: [...body.rows, { code, price: '1' }] });
    assert.equal(result.token, null);
    assert.ok(result.review[1].error);
  }
  for (const price of ['0', '-1', '12.345', '1,5', '', '1e6']) {
    assert.equal(amount(price), null);
    assert.equal((await run({ ...body, rows: [{ code: 'A', price }] })).token, null);
  }
  assert.equal(amount('₹ 1,23,456.20'), 123456.2);
});
test('company code must identify one product', async () => {
  const { run, products, product } = fixture();
  const data = { by: 'company', rows: [{ code: '001', price: '20' }] };
  assert.ok((await run(data)).token);
  products.push({ ...product, productId: '2' });
  assert.equal((await run(data)).token, null);
});

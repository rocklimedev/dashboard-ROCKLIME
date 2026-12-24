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
    Product: {
      findAll: async () => products,
      async create(data, opts) {
        assert.equal(opts.transaction, transaction);
        products.push({ ...data, productId: String(products.length + 1) });
      },
    },
    sequelize: { transaction: (fn) => fn(transaction) },
  };
  const body = { by: 'product', rows: [{ code: 'A', price: '25.50' }] };
  return {
    product,
    products,
    body,
    run: (data = body, commit = false, user = 'u', allowCreate = false) =>
      pricing(db, data, user, commit, allowCreate),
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
test('an import without valid changes cannot be submitted', async () => {
  const { body, run } = fixture();
  for (const code of ['a']) {
    const result = await run({ ...body, rows: [...body.rows, { code, price: '1' }] });
    assert.equal(result.token, null);
    assert.ok(result.review[1].error);
  }
  for (const code of ['missing', '']) {
    assert.equal((await run({ ...body, rows: [{ code, price: '1' }] })).token, null);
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

test('only valid changes are applied in a mixed import', async () => {
  const { run, body, products, product } = fixture();
  products.push(
    { ...product, productId: '2', product_code: 'B', meta: { sellingPrice: 9 } },
    { ...product, productId: '3', product_code: 'C', meta: 'malformed' },
  );
  body.rows.push(
    { code: 'missing', price: '1' },
    { code: 'B', price: '-1' },
    { code: 'C', price: '10' },
    { code: '', price: '12' },
  );
  const { token, count, review } = await run();
  assert.equal(count, 1);
  assert.ok(review.slice(1).every((r) => r.error));
  assert.deepEqual(await run({ ...body, token, confirmed: true }, true), {
    count: 1,
    created: 0,
    skipped: 4,
  });
  assert.equal(product.meta.sellingPrice, 25.5);
  assert.equal(products[1].meta.sellingPrice, 9);
  assert.equal(products[2].meta, 'malformed');
});

test('ambiguous company codes stay skipped during confirmation', async () => {
  const { run, products, product } = fixture();
  products.push(
    { ...product, productId: '2' },
    {
      ...product,
      productId: '3',
      meta: { companyCode: '002', sellingPrice: 10 },
    },
  );
  const body = {
    by: 'company',
    rows: [
      { code: '001', price: '12' },
      { code: '002', price: '30' },
    ],
  };
  const { token } = await run(body);
  assert.deepEqual(await run({ ...body, token, confirmed: true }, true), {
    count: 1,
    created: 0,
    skipped: 1,
  });
  assert.equal(product.meta.sellingPrice, 10);
  assert.equal(products[2].meta.sellingPrice, 30);
});
test('workbook combines ERP and company codes and skips repeated products across tabs', async () => {
  const { run, products, product } = fixture();
  products.push(
    {
      ...product,
      productId: '2',
      product_code: 'B',
      meta: { companyCode: '002', sellingPrice: 12 },
    },
    {
      ...product,
      productId: '3',
      product_code: 'C',
      meta: { companyCode: '003', sellingPrice: 15 },
    },
  );
  const body = {
    by: 'mixed',
    rows: [
      { by: 'product', code: 'A', price: '20' },
      { by: 'company', code: '001', price: '25' },
      { by: 'product', code: 'B', price: '30' },
      { by: 'company', code: '003', price: '40' },
      { by: 'company', code: 'missing', price: '20' },
    ],
  };
  const { token, review, count } = await run(body);
  assert.equal(count, 2);
  assert.ok(review[0].error && review[1].error && review[4].error);
  assert.deepEqual(await run({ ...body, token, confirmed: true }, true), {
    count: 2,
    created: 0,
    skipped: 3,
  });
  assert.deepEqual(
    products.map((p) => p.meta.sellingPrice),
    [10, 30, 40],
  );
});

test('create one missing product while updating a match and skipping other missing rows', async () => {
  const { run, products, body } = fixture();
  body.rows.push({ code: 'B', price: '50', name: 'Basin' }, { code: 'C', price: '11' });
  const { token, review } = await run(body, false, 'u', true);
  assert.ok(review[1].canCreate && review[2].canCreate);
  const request = { ...body, token, confirmed: true, createRows: [1] };
  await assert.rejects(run(request, true), /permission/);
  await assert.rejects(run({ ...request, createRows: [0] }, true, 'u', true), /eligible/);
  await assert.rejects(run({ ...request, createRows: [1, 1] }, true, 'u', true), /selection/);
  assert.deepEqual(await run(request, true, 'u', true), { count: 1, created: 1, skipped: 1 });
  assert.equal(products.length, 2);
  assert.equal(products[1].name, 'Basin');
  assert.equal(products[1].quantity, 0);
  assert.equal(products[1].status, 'out_of_stock');
  assert.equal(products[1].meta['9ba862ef-f993-4873-95ef-1fef10036aa5'], 50);
  assert.equal(products[0].meta.sellingPrice, 25.5);
});
test('add all eligible products even when no existing prices change', async () => {
  const { run, products } = fixture();
  const body = {
    by: 'company',
    rows: ['002', '003', '004', '004', 'A', '005'].map((code) => ({
      code,
      price: code === '005' ? 'invalid' : '12',
    })),
  };
  const { token, review } = await run(body, false, 'u', true);
  const createRows = review.flatMap((r, i) => (r.canCreate ? [i] : []));
  assert.deepEqual(createRows, [0, 1]);
  const request = { ...body, token, confirmed: true, createRows };
  assert.deepEqual(await run(request, true, 'u', true), { count: 0, created: 2, skipped: 4 });
  assert.equal(products[1].name, '002');
  assert.equal(require('../../lib/productCompanyCode').productCompanyCode(products[2]), '003');
  await assert.rejects(run(request, true, 'u', true), /changed/);
});
test('creation requires a fresh preview if a missing product appears', async () => {
  const { run, products, product } = fixture();
  const body = { by: 'product', rows: [{ code: 'X', price: '123' }] };
  const { token } = await run(body, false, 'u', true);
  products.push({ ...product, product_code: 'X', productId: 'x' });
  await assert.rejects(
    run({ ...body, token, confirmed: true, createRows: [0] }, true, 'u', true),
    /changed/,
  );
  assert.equal(products.length, 2);
});

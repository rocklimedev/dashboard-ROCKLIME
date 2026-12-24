const test = require('node:test');
const assert = require('node:assert/strict');
const summarize = require('../modules/stock/reservation-summary');

test('reports only new reservations, including a partial fill, across orders', () => {
  const items = [{ productId: 'X', quantity: 2 }, { productId: 'X', quantity: 3 }];
  const rows = summarize(items, [
    { orderId: 1, orderNo: 'A', lines: [
      { productId: 'X', reserved: 6, newlyReserved: 3, backordered: 0 },
      { productId: 'Y', newlyReserved: 4 },
    ] },
    { orderId: 2, orderNo: 'B', lines: [
      { productId: 'X', newlyReserved: 2, backordered: 1 },
    ] },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].added, 5);
  assert.equal(rows[0].newlyReserved, 5);
  assert.deepEqual(rows[0].orders, [
    { orderId: 1, orderNo: 'A', quantity: 3, waiting: 0 },
    { orderId: 2, orderNo: 'B', quantity: 2, waiting: 1 },
  ]);
});

test('existing reservations alone do not trigger an alert', () => {
  assert.deepEqual(summarize([{ productId: 'X', quantity: 12 }], [
    { orderId: 1, lines: [{ productId: 'X', reserved: 5, newlyReserved: 0 }] },
  ]), []);
});

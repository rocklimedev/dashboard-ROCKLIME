const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeFlatPrice } = require('./flatPrice');

test('product prices distinguish zero from clearing a suggestion', () => {
  for (const value of [0, '0', '0.00']) assert.equal(normalizeFlatPrice(value), 0);
  for (const value of [null, '']) assert.equal(normalizeFlatPrice(value), null);
  assert.equal(normalizeFlatPrice('9999999999.99'), 9999999999.99);
});

test('reject invalid, negative, imprecise and oversized prices', () => {
  for (const value of [undefined, -1, true, [], ' ', 'abc', Infinity, 1.234, 10000000000])
    assert.equal(normalizeFlatPrice(value), undefined);
});

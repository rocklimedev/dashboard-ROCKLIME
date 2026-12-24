const test = require('node:test');
const assert = require('node:assert/strict');
const deliveryStatus = require('../modules/orders/delivery-status');

test('delivery keeps an order dispatchable until all lines have shipped', () => {
  const delivered = { status: 'DELIVERED' };
  const pending = [{ needed: 0 }, { needed: 2 }];
  assert.equal(deliveryStatus(pending, [delivered]), 'PARTIALLY_DISPATCHED');
  const sent = [{ needed: 0 }, { needed: 0 }];
  assert.equal(deliveryStatus(sent, [delivered, { status: 'DISPATCHED' }]), 'PARTIALLY_DELIVERED');
  assert.equal(deliveryStatus(sent, [delivered, delivered]), 'DELIVERED');
});

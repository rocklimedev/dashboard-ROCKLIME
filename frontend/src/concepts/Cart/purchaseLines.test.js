import test from 'node:test';
import assert from 'node:assert/strict';
import { purchaseLines, restorePurchaseEdits } from './purchaseLines.js';
import { poTotals } from '../../utils/poMath.js';

const cart = [
  { productId: 'A', name: 'Tap', price: 250, quantity: 2 },
  { productId: 'B', price: 100, quantity: 1 },
];
test('purchase rates, per-piece discounts and freight use PO math in the cart and review', () => {
  const edits = { A: { unitPrice: 200, discountType: 'fixed', discount: 10 }, B: { discount: 20 } };
  const items = purchaseLines(cart, edits);
  const totals = poTotals({ items, freight: 35 });
  assert.deepEqual(
    totals.lines.map((line) => line.net),
    [380, 80],
  );
  assert.equal(totals.grandTotal, 495);
  assert.equal(cart[0].price, 250);
});
test('draft pricing follows product IDs when the cart is reordered, changed or cleared', () => {
  const snapshot = {
    layout: { localCartItems: cart },
    parent: { purchaseOrderData: { items: purchaseLines(cart, { A: { unitPrice: 125 } }) } },
  };
  const edits = restorePurchaseEdits(snapshot);
  const changed = purchaseLines(
    [
      { productId: 'C', price: 55 },
      { ...cart[0], quantity: 3 },
    ],
    edits,
  );
  assert.deepEqual(
    changed.map((i) => [i.productId, i.quantity, i.unitPrice]),
    [
      ['C', 1, 55],
      ['A', 3, 125],
    ],
  );
  assert.deepEqual(purchaseLines([], edits), []);
});
test('legacy review quantity and purchase rate are restored', () => {
  const snapshot = {
    layout: { localCartItems: cart },
    parent: { purchaseOrderData: { items: [{ productId: 'A', quantity: 5, unitPrice: 70 }] } },
  };
  const [item] = purchaseLines(cart, restorePurchaseEdits(snapshot));
  assert.equal(item.quantity, 5);
  assert.equal(item.unitPrice, 70);
});

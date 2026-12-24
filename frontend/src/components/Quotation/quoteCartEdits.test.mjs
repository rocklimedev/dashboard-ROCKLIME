import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogItem,
  moveUnits,
  resizeAllocation,
  quotationLine,
  applyCatalogUpdates,
} from './quoteCartEdits.js';
import { reconcileQuotationItems } from './quotationCartHelpers.js';
import { quotationTotals } from '../../utils/quotationMath.js';
import { quoteRoomGroups } from './quoteRoomGroups.js';
const a = { floorId: 'ground', roomId: 'A' };
const b = { floorId: 'ground', roomId: 'B' };
const floors = [{ floorId: 'ground', rooms: [a, b] }];
const tap = {
  productId: 'tap',
  price: 100,
  quantity: 4,
  locations: [
    { ...a, assignedQuantity: 2 },
    { ...b, assignedQuantity: 1 },
  ],
};

test('catalogue add increments only the destination, retaining the loose quantity', () => {
  const result = catalogItem(
    tap,
    { ...tap, quantity: 5 },
    { name: 'Mixer' },
    b,
    null,
    null,
    'id',
    1,
  );
  assert.deepEqual(
    result.locations.map((l) => l.assignedQuantity),
    [2, 2],
  );
  assert.equal(quotationLine(result, {}, {}).locations.at(-1).assignedQuantity, 1);
  assert.equal(tap.locations[1].assignedQuantity, 1);
});
test('adding a variant creates an attached optional line, excluded from the quote', () => {
  const option = catalogItem(
    null,
    { productId: 'new', quantity: 1, price: 1000 },
    { name: 'Variant' },
    a,
    tap,
    'variant',
  );
  const totals = quotationTotals({ items: [tap, option] });
  assert.equal(option.isOptionFor, tap.productId);
  assert.equal(totals.grandTotal, 400);
  assert.equal(totals.optionalTotal, 1000);
});
test('split, move, resize and remove allocations without touching other room quantities', () => {
  const split = moveUnits(tap, a, null, 1);
  assert.equal(split.quantity, 4);
  assert.equal(quoteRoomGroups(floors, [split]).globalUnassigned[0]._viewAssignedQty, 2);
  const moved = moveUnits(split, null, b, 2);
  assert.equal(moved.locations[1].assignedQuantity, 3);
  const reduced = resizeAllocation(moved, floors, b.floorId, b.roomId, 1, false);
  assert.equal(reduced.quantity, 2);
  assert.equal(reduced.locations[0].assignedQuantity, 1);
  assert.deepEqual(resizeAllocation(moved, floors, b.floorId, b.roomId, 0, false), {
    quantity: 1,
    locations: [moved.locations[0]],
  });
  assert.equal(resizeAllocation(tap, floors, null, null, 2, true).quantity, 5);
});
test('selective resync survives server refresh and per-unit pricing reaches the save payload', () => {
  const [item] = applyCatalogUpdates([{ ...tap, imageUrl: 'old', additionalDiscount: 5 }], {
    tap: { sellingPrice: 125 },
  });
  const [restored] = reconcileQuotationItems([tap], [item]);
  const line = quotationLine(restored, { tap: 10 }, { tap: 'fixed' });
  assert.equal(line.imageUrl, 'old');
  assert.equal(line.sellingPrice, 125);
  assert.equal(line.discountAmount, 40);
  assert.equal(line.total, 440);
  assert.ok(!('quotationPrice' in line));
  const [cleared] = applyCatalogUpdates([restored], { tap: { imageUrl: '' } });
  assert.equal(cleared.price, 125);
  assert.equal(cleared.imageUrl, '');
  assert.equal(quotationLine({ ...cleared, flatPrice: 50 }, {}, {}).total, 180);
});
test('room-specific sort order stays independent of the cart order', () => {
  const items = [tap, { ...tap, productId: 'sink' }].map((i, index) => ({
    ...i,
    locations: i.locations.map((l) => ({ ...l, priority: l.roomId === 'A' ? index : 1 - index })),
  }));
  const rooms = quoteRoomGroups(floors, items).floors[0].rooms;
  assert.deepEqual(
    rooms.map((r) => r.items[0].productId),
    ['tap', 'sink'],
  );
});

test('two shares in one room can be changed independently', () => {
  const row = {
    ...tap,
    locations: [
      { ...a, assignedQuantity: 1, shareId: 'first' },
      { ...a, assignedQuantity: 3, shareId: 'second' },
    ],
  };
  const changed = resizeAllocation(row, floors, 'ground', 'A', 2, false, 1);
  assert.deepEqual(
    changed.locations.map((l) => l.assignedQuantity),
    [1, 2],
  );
  const moved = moveUnits(row, { ...a, index: 1 }, b, 2, 'moved', 1);
  assert.deepEqual(
    moved.locations.map((l) => l.assignedQuantity),
    [1, 1, 2],
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteRoomGroups, allocatedNet } from './quoteRoomGroups.js';
import { quotationTotals } from '../../utils/quotationMath.js';
const floors = [{ floorId: 'F', rooms: [{ roomId: 'A' }, { roomId: 'B' }] }];
const location = (roomId) => ({ floorId: 'F', roomId, assignedQuantity: 1 });
test('discounted split lines and unassigned remainder reconcile with the GST-exclusive quote', () => {
  const items = [
    {
      productId: 'tap',
      quantity: 3,
      price: 100,
      discount: 10,
      locations: [location('A'), location('B')],
    },
    { productId: 'handle', price: 400, quantity: 1, optionType: 'upgrade' },
  ];
  const { lines } = quotationTotals({
    items,
    discountMode: 'advanced',
    gstBasis: 'exclusive',
    gstRate: 18,
  });
  const group = quoteRoomGroups(floors, items);
  const rows = [...group.floors[0].rooms.flatMap((r) => r.items), ...group.globalUnassigned];
  assert.deepEqual(
    rows.map((i) => i._viewAssignedQty),
    [1, 1, 1],
  );
  assert.equal(
    rows.reduce((sum, i) => sum + Math.round(100 * allocatedNet(i, lines[0].net)), 0),
    Math.round(lines[0].net * 100),
  );
  assert.equal(items[0]._viewOffset, undefined);
});
test('deleted rooms move only their share to unassigned and legacy assignments stay visible', () => {
  const group = quoteRoomGroups(floors, [
    { quantity: 2, locations: [location('A'), location('deleted')] },
    { quantity: 3, floorId: 'F', roomId: 'B' },
  ]);
  assert.equal(group.globalUnassigned[0]._viewAssignedQty, 1);
  assert.equal(group.floors[0].rooms[1].items[0]._viewAssignedQty, 3);
  assert.equal(allocatedNet(group.globalUnassigned[0], 100), 50);
});

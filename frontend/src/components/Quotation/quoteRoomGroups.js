import { isOptional } from '../../utils/quotationMath.js';

export const getItemLocations = (item) => {
  if (Array.isArray(item?.locations) && item.locations.length > 0) {
    return item.locations;
  }
  if (item?.floorId) {
    return [
      {
        floorId: item.floorId,
        roomId: item.roomId || null,
        assignedQuantity: item.quantity || 1,
        floorName: item.floorName,
        roomName: item.roomName,
      },
    ];
  }
  return [];
};

export const allocationKey = (item, index) =>
  index == null ? item.productId || item.id : (item.productId || item.id) + '::allocation:' + index;

export function quoteRoomGroups(floors, items) {
  const tree = floors.map((f) => ({
    ...f,
    rooms: (f.rooms || []).map((r) => ({ ...r, items: [] })),
  }));
  const globalUnassigned = [];
  for (const item of items) {
    if (isOptional(item)) continue;
    const total = Number(item.quantity) || 1;
    let used = 0;
    for (const [index, loc] of getItemLocations(item).entries()) {
      const floor = tree.find((f) => f.floorId === loc.floorId);
      const room = floor?.rooms.find((r) => r.roomId === loc.roomId);
      if (!room) continue;
      const qty = Math.min(total - used, Number(loc.assignedQuantity) || 0);
      if (qty <= 0) continue;
      room.items.push({
        ...item,
        _viewIndex: index,
        _viewFloorId: loc.floorId,
        _viewRoomId: loc.roomId,
        _viewAssignedQty: qty,
        _viewOffset: used,
        _viewPriority: loc.priority ?? item.priority ?? 0,
      });
      used += qty;
    }
    if (!used) globalUnassigned.push(item);
    else if (used < total)
      globalUnassigned.push({
        ...item,
        _viewAssignedQty: total - used,
        _viewOffset: used,
        _partialUnassigned: true,
      });
  }
  for (const floor of tree)
    for (const room of floor.rooms) room.items.sort((a, b) => a._viewPriority - b._viewPriority);
  return { floors: tree, globalUnassigned };
}

// Round cumulative shares so a split line never creates or loses a paisa.
export function allocatedNet(item, net) {
  if (item._viewAssignedQty == null) return net;
  const paise = Math.round(net * 100);
  const share = (qty) => Math.round((paise * qty) / (Number(item.quantity) || 1));
  return (share(item._viewOffset + item._viewAssignedQty) - share(item._viewOffset)) / 100;
}

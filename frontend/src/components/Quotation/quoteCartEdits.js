import { getItemLocations } from './quoteRoomGroups.js';
import { productCompanyCode, productImage } from './productSyncHelpers.js';
import { lineAmounts } from '../../utils/quotationMath.js';

export function withLocations(item, locations) {
  const assigned = locations.filter((l) => l.roomId && l.floorId && l.assignedQuantity > 0);
  const first = assigned[0];
  return {
    ...item,
    locations: assigned,
    floorId: first?.floorId ?? null,
    roomId: first?.roomId ?? null,
    floorName: first?.floorName ?? null,
    roomName: first?.roomName ?? null,
    assignedQuantity: first?.assignedQuantity ?? item.quantity,
  };
}

export function roomTarget(floor, room) {
  return room
    ? {
        floorId: floor.floorId,
        floorName: floor.floorName,
        roomId: room.roomId,
        roomName: room.roomName,
      }
    : null;
}

// A cart has one line per product. Keep the remainder implicit until the quotation is saved.
export function moveUnits(item, source, target, amount, shareId, priority) {
  const locations = getItemLocations(item).map((l) => ({ ...l }));
  const find = (where) =>
    locations.find((l) => l.floorId === where.floorId && l.roomId === where.roomId);
  if (source) {
    const old = source.index == null ? find(source) : locations[source.index];
    if (!old || Number(old.assignedQuantity) < amount)
      throw new Error('Room quantities changed. Reopen this product.');
    old.assignedQuantity = Number(old.assignedQuantity) - amount;
  }
  if (target) {
    const existing = find(target);
    if (existing) existing.assignedQuantity = Number(existing.assignedQuantity) + amount;
    else locations.push({ ...target, assignedQuantity: amount, shareId, priority });
  }
  return withLocations(item, locations);
}

export function catalogItem(previous, server, product, target, parent, type, shareId, priority) {
  const next = {
    ...server,
    ...previous,
    quantity: server.quantity,
    total: server.total,
    name: previous?.name || product.name || server.name,
    companyCode: productCompanyCode(product) || server.companyCode || previous?.companyCode,
    imageUrl: previous?.imageUrl ?? productImage(product),
    priority: previous?.priority ?? priority,
  };
  if (parent)
    return {
      ...next,
      isOption: true,
      isOptionFor: parent.productId,
      parentProductId: parent.productId,
      optionType: type,
      groupId: parent.groupId,
    };
  if (previous && !previous.locations?.length && previous.floorId)
    next.locations = getItemLocations(previous);
  return target ? moveUnits(next, null, target, 1, shareId, priority) : next;
}

export function applyCatalogUpdates(items, updates) {
  return items.map((item) => {
    const patch = updates[item.productId];
    if (!patch) return item;
    const price = patch.sellingPrice ?? item.price;
    return {
      ...item,
      ...patch,
      price,
      total: price * item.quantity,
      ...(patch.sellingPrice != null ? { quotationPrice: price } : {}),
    };
  });
}

export function resizeAllocation(item, floors, floorId, roomId, qty, partial, index) {
  const all = getItemLocations(item);
  const locations = all.filter((loc) =>
    floors.some((f) => f.floorId === loc.floorId && f.rooms?.some((r) => r.roomId === loc.roomId)),
  );
  const location = locations.find(
    (l) => l.floorId === floorId && l.roomId === roomId && (index == null || l === all[index]),
  );
  if (!partial && !location) return null;
  const current = partial
    ? Number(item.quantity) - locations.reduce((sum, l) => sum + Number(l.assignedQuantity), 0)
    : Number(location.assignedQuantity);
  const quantity = Number(item.quantity) - current + qty;
  return {
    quantity,
    locations: locations
      .map((l) => (l === location ? { ...l, assignedQuantity: qty } : l))
      .filter((l) => l.assignedQuantity > 0),
  };
}

export function quotationLine(item, discounts, types) {
  const { quotationPrice, ...rest } = item;
  const price = quotationPrice ?? item.price;
  const line = {
    ...rest,
    price,
    sellingPrice: price,
    discount: Number(discounts[item.productId]) || 0,
    discountType: types[item.productId] || 'percent',
  };
  const { net, discount } = lineAmounts(line);
  const locations = getItemLocations(item).filter((l) => l.floorId && l.roomId);
  const remaining =
    Number(item.quantity) - locations.reduce((n, l) => n + Number(l.assignedQuantity), 0);
  if (locations.length && remaining > 0)
    locations.push({
      floorId: null,
      roomId: null,
      assignedQuantity: remaining,
      priority: item.priority ?? 0,
    });
  return { ...line, locations, discountAmount: discount, total: net };
}

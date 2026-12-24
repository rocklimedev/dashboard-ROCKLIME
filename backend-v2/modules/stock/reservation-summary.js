module.exports = function reservationSummary(items, allocations) {
  const rows = new Map();
  for (const { productId, quantity } of items) {
    if (!rows.has(productId)) {
      rows.set(productId, { productId, added: 0, newlyReserved: 0, orders: [], onHand: 0, reserved: 0 });
    }
    rows.get(productId).added += Number(quantity);
  }
  for (const { orderId, orderNo, lines } of allocations) {
    for (const { productId, newlyReserved, backordered } of lines) {
      const row = rows.get(productId);
      if (!row || !newlyReserved) continue;
      row.newlyReserved += newlyReserved;
      row.orders.push({ orderId, orderNo, quantity: newlyReserved, waiting: backordered });
    }
  }
  return [...rows.values()].filter((row) => row.newlyReserved > 0);
};

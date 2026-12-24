module.exports = function deliveryStatus(needs, live) {
  // A delivered shipment can cover only part of the order.
  if (needs.some((line) => line.needed > 0)) return 'PARTIALLY_DISPATCHED';
  if (needs.length && live.length && live.every((d) => d.status === 'DELIVERED')) {
    return 'DELIVERED';
  }
  return 'PARTIALLY_DELIVERED';
};

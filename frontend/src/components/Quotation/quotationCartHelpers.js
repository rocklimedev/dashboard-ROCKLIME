export function reconcileQuotationItems(serverItems, localItems = []) {
  return serverItems.map((server) => {
    const local = localItems.find(
      (item) => (item.id && item.id === server.id) || item.productId === server.productId,
    );
    return {
      ...server,
      ...local,
      ...(server.companyCode ? { companyCode: server.companyCode } : {}),
      id: local?.id || server.id || server.productId,
      productId: server.productId,
      price: local?.quotationPrice ?? server.price,
      quantity: server.quantity,
      total: local?.quotationPrice != null ? local.quotationPrice * server.quantity : server.total,
      locations: local?.locations ?? server.locations ?? [],
      priority: local?.priority ?? server.priority ?? 0,
    };
  });
}

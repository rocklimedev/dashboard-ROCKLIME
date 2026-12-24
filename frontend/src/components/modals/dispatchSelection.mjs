export function orderDispatchLines(products, dispatches, stock) {
  const sent = new Map();
  for (const dispatch of dispatches) {
    if (dispatch.status === 'RETURNED') continue;
    for (const item of dispatch.items || []) {
      sent.set(item.productId, (sent.get(item.productId) || 0) + Number(item.quantity || 0));
    }
  }
  const balances = new Map(stock.map((line) => [line.productId, line]));
  const rows = new Map();
  for (const product of products) {
    if (
      product.isOption ||
      product.isOptionFor ||
      (product.optionType && product.optionType !== 'main')
    )
      continue;
    const productId = product.productId || product.id;
    const balance = balances.get(productId);
    const row = rows.get(productId) || {
      ...product,
      productId,
      sourceLineKey: productId,
      quantity: 0,
      companyCode: product.companyCode || balance?.companyCode,
      productCode: product.productCode || product.product_code || balance?.productCode,
      dispatched: sent.get(productId) || 0,
      availableQuantity: balance?.dispatchableNow,
    };
    row.quantity += Number(product.quantity ?? product.qty) || 0;
    row.remaining = Math.max(0, row.quantity - row.dispatched);
    rows.set(productId, row);
  }
  return [...rows.values()];
}

export function dispatchSelection(lines, mode, partial) {
  return Object.fromEntries(
    lines.map(({ sourceLineKey, remaining }) => [
      sourceLineKey,
      mode === 'full' ? remaining : Math.max(0, Math.min(remaining, partial[sourceLineKey] || 0)),
    ]),
  );
}

export function purchaseLines(items, edits) {
  return items.map((item) => {
    const productId = item.productId || item.id;
    const edit = edits[productId] || {};
    return {
      ...item,
      productId,
      name: item.name || 'Unnamed product',
      quantity: Number(edit.quantity ?? item.quantity) || 1,
      unitPrice: Number(edit.unitPrice ?? (item.price || item.mrp || item.unitPrice || 0)),
      mrp: Number(item.mrp || item.price || 0),
      discount: Number(edit.discount) || 0,
      discountType: edit.discountType || 'percent',
      imageUrl: item.imageUrl || (Array.isArray(item.images) ? item.images[0] : undefined),
      productCode: item.product_code || item.code || item.productCode || '',
    };
  });
}

// A legacy review could have a different quantity from the underlying cart.
export function restorePurchaseEdits(snapshot) {
  const quantities = new Map(
    (snapshot?.layout?.localCartItems || []).map((item) => [item.productId, item.quantity]),
  );
  const edits = {};
  for (const line of snapshot?.parent?.purchaseOrderData?.items || []) {
    const { productId, unitPrice, discount, discountType, quantity } = line;
    if (!quantities.has(productId)) continue;
    edits[productId] = {
      unitPrice,
      discount,
      discountType,
      ...(Number(quantity) !== Number(quantities.get(productId)) ? { quantity } : {}),
    };
  }
  return edits;
}

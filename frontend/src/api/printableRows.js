const sources = {
  order: ['/order/all'],
  quotation: ['/quotation/'],
  po: ['/purchase-orders'],
  stock: ['/products', { tab: 'all' }],
  lowstock: ['/products/low-stock', { threshold: 10 }],
};

// Only publish a complete report, including when the server caps the requested page size.
export async function loadPrintableRows(key, request, signal) {
  const [url, filters] = sources[key];
  const rows = [];
  for (let page = 1; ; page++) {
    if (signal.aborted) return { error: { status: 'CUSTOM_ERROR', error: 'Cancelled' } };
    const { data, error } = await request({ url, params: { ...filters, page, limit: 500 } });
    if (error) return { error };
    const result = data?.purchaseOrders ?? data;
    const batch = key === 'lowstock' ? result?.products : (result?.data ?? result);
    const total = Number(result?.pagination?.total ?? result?.totalLowStock ?? batch?.length);
    if (
      !Array.isArray(batch) ||
      !Number.isSafeInteger(total) ||
      total < 0 ||
      (!batch.length && rows.length < total)
    ) {
      return { error: { status: 'CUSTOM_ERROR', error: 'Incomplete report data' } };
    }
    rows.push(...batch);
    if (rows.length >= total) return { data: rows };
  }
}

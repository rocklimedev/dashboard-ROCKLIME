function card(query, url, records) {
  const checking = query.isFetching || query.isUninitialized;
  const failed = query.isError || !records;
  return {
    checking,
    failed,
    url,
    records: records || [],
    missing: !checking && !failed && !url && records.length === 0,
  };
}

export function orderDocumentCards(order, invoices, passes) {
  const issued = invoices.currentData?.invoices
    ?.filter((item) => item.status === 'ISSUED')
    .map(({ id, invoiceNo }) => ({ id, label: invoiceNo, path: '/order/invoices/' + id }));
  const active = passes.currentData?.data
    ?.filter((pass) => pass.orderId === order.id)
    .map(({ id, gpNo, source }) => {
      const key = source === 'manual' ? 'manual-' + id : id;
      return { id: key, label: gpNo, path: '/orders/gate-passes/' + key };
    });
  // Generated PDF links can remain on the order after cancellation or deletion.
  const invoiceUrl =
    order.invoiceLink?.includes('/public/inv/') && !issued?.length ? null : order.invoiceLink;
  const passUrl =
    order.gatePassLink?.includes('/public/gp/') && !active?.length ? null : order.gatePassLink;
  return {
    invoice: card(invoices, invoiceUrl, issued),
    gatePass: card(passes, passUrl, active),
  };
}

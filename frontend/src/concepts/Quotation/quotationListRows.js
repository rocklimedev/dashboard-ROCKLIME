export function quotationListRows(response, type) {
  const rows = Array.isArray(response?.data) ? response.data : [];
  if (!type) return rows;
  return rows.filter((row) => {
    const kind = String(row.quotationType ?? '')
      .trim()
      .toLowerCase();
    return kind === type || kind === 'mixed' || (type === 'tiles' && kind === 'tile');
  });
}

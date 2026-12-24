import * as XLSX from 'xlsx';
function suggest(headers, aliases) {
  const hits = headers.flatMap((h, i) =>
    aliases.includes(
      String(h)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ''),
    )
      ? [i]
      : [],
  );
  return hits.length === 1 ? hits[0] : undefined;
}
export function parse(book, name) {
  const sheet = book.Sheets[name];
  const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
  if (range.e.r - range.s.r > 5000 || range.e.c - range.s.c > 199)
    throw Error('Use up to 5,000 data rows and 200 columns per sheet.');
  const [headers, ...data] = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    blankrows: true,
    raw: true,
  });
  const rows = data
    .map((cells, i) => ({ cells, line: range.s.r + i + 2 }))
    .filter((r) => r.cells.some((c) => String(c).trim()));
  if (!headers || !rows.length) throw Error('Include column headings and at least one data row.');
  const product = suggest(headers, [
    'productcode',
    'erpproductcode',
    'erpcode',
    'sku',
    'itemcode',
    'stockcode',
    'code',
  ]);
  const company = suggest(headers, [
    'companycode',
    'manufacturercode',
    'vendorcode',
    'suppliercode',
    'articlecode',
  ]);
  const price = suggest(headers, [
    'newsellingprice',
    'sellingprice',
    'newprice',
    'mrp',
    'price',
    'rate',
    'listprice',
    'revisedmrp',
    'newmrp',
    'retailprice',
    'mrpinr',
    'sellingpriceinr',
  ]);
  return {
    name,
    headers,
    rows,
    start: range.s.c,
    by: product === undefined && company !== undefined ? 'company' : 'product',
    productName: suggest(headers, ['name', 'productname', 'itemname', 'producttitle']),
    code: product ?? company,
    price,
  };
}

export function combine(book, sheets) {
  const rows = [],
    locations = [];
  const by = sheets.every((s) => s.by === sheets[0].by) ? sheets[0].by : 'mixed';
  for (const { name, start, code, price, productName, by: method, rows: records } of sheets) {
    const ws = book.Sheets[name];
    for (const { cells, line } of records) {
      const cell = ws[XLSX.utils.encode_cell({ r: line - 1, c: start + code })];
      rows.push({
        ...(by === 'mixed' ? { by: method } : {}),
        code: String(
          cell?.t === 'n' && cell.w && /^0\d+$/.test(cell.w) ? cell.w : cells[code],
        ).trim(),
        price: String(cells[price]).trim(),
        ...(productName != null ? { name: String(cells[productName] ?? '').trim() } : {}),
      });
      locations.push({ sheet: name, line });
    }
  }
  return { body: { by, rows }, locations };
}

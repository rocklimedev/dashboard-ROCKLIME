const path = require('path');
const PDFDocument = require('pdfkit');

const logo = path.join(__dirname, '../../assets/quotation/logo-red.png');
const MARGIN = 35;
const INK = '#1a1a1a';
const MUTED = '#666666';
const RED = '#e71921';
const RULE = '#d5d5d5';
const date = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  timeZone: 'Asia/Kolkata',
});
const columns = [
  ['Date', 52],
  ['Entry no.', 78],
  ['Item description', 175],
  ['Code', 74],
  ['Qty out', 48, 'right'],
  ['Qty in', 48, 'right'],
  ['Client', 74],
  ['Brand', 57],
  ['Order ref. ID', 74],
  ['Issued / received by', 92],
];

function renderStockRegister(register, company = {}) {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: 0,
    info: { Title: `Stock Register ${register.sheetNo}` },
  });
  const chunks = [];
  const buffer = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const right = doc.page.width - MARGIN;
  const width = right - MARGIN;
  const footer = doc.page.height - 29;
  const bottom = footer - 52;
  const text = (value, x, y, { size = 8, color = INK, bold, ...layout } = {}) =>
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(size)
      .fillColor(color)
      .text(String(value ?? ''), x, y, layout);
  const label = (value, x, y, color = MUTED) =>
    text(value.toUpperCase(), x, y, { color, size: 5.5, characterSpacing: 0.9, lineBreak: false });
  const line = (x, y, end = right, color = RULE, weight = 0.5) =>
    doc.lineWidth(weight).moveTo(x, y).lineTo(end, y).strokeColor(color).stroke();
  const fill = (x, y, w, h, color) => doc.rect(x, y, w, h).fill(color);
  const cells = (values, y, height, heading = false) => {
    const total = columns.reduce((sum, [, part]) => sum + part, 0);
    let x = MARGIN;
    columns.forEach(([, part, align], index) => {
      const w = (part / total) * width;
      text(values[index], x + 5, y, {
        width: w - 10,
        height,
        align,
        ellipsis: true,
        bold: heading,
        size: heading ? 5.7 : 7.5,
        color: heading ? '#fff' : INK,
        characterSpacing: heading ? 0.6 : 0,
      });
      x += w;
    });
  };
  let page = 0;
  const pageHeader = () => {
    page += 1;
    doc.image(logo, MARGIN + 2, 22, { fit: [88, 34], valign: 'center' });
    doc.lineWidth(0.5).moveTo(136, 21).lineTo(136, 57).strokeColor(RULE).stroke();
    text('Stock Register', 144, 33, { size: 12, bold: true });
    line(MARGIN, 69, right, INK, 1.4);
    fill(MARGIN, 84, width, 30, '#f0f0f0');
    fill(MARGIN, 84, 1.5, 30, RED);
    [
      ['Store / location', register.location],
      ['Month', register.month],
      ['Store in-charge', register.storeInCharge],
      ['Sheet no.', register.sheetNo],
    ].forEach(([title, value], index) => {
      const x = MARGIN + 7 + (index * width) / 4;
      label(title, x, 91);
      text(value, x, 100, { width: width / 4 - 14, height: 12, ellipsis: true });
    });
    fill(MARGIN, 134, width, 19, INK);
    cells(
      columns.map(([title]) => title.toUpperCase()),
      140,
      10,
      true,
    );
    line(MARGIN, footer);
    text(
      [company.address, company.phone, company.website].filter(Boolean).join('  ·  '),
      MARGIN,
      footer + 4,
      { color: MUTED, size: 5.5, width: width - 46, height: 10, ellipsis: true },
    );
    text(page, right - 40, footer + 4, { color: MUTED, size: 5.5, width: 40, align: 'right' });
    return 153;
  };
  let y = pageHeader();
  const rowHeight = 22;
  for (let index = 0; index < Math.max(16, register.data.length); index++) {
    if (y + rowHeight > bottom) {
      line(MARGIN, y);
      doc.addPage();
      y = pageHeader();
    }
    const row = register.data[index];
    if (index % 2) fill(MARGIN, y, width, rowHeight, '#f5f5f5');
    if (row) {
      const item = [
        row.productName || 'Product unavailable',
        register.location === 'All godowns' ? row.warehouse : null,
      ]
        .filter(Boolean)
        .join('\n');
      cells(
        [
          date.format(new Date(row.createdAt)),
          row.entryNo,
          item,
          row.productCode,
          row.qtyOut,
          row.qtyIn,
          row.client,
          row.brand,
          row.orderRef,
          row.handledBy,
        ],
        y + 3,
        rowHeight - 3,
      );
    }
    y += rowHeight;
  }
  line(MARGIN, y);
  const signatureY = Math.max(y + 16, bottom + 17);
  const signatureWidth = (width - 28) / 2;
  ['Store in-charge', 'Verified by'].forEach((title, index) => {
    const x = MARGIN + index * (signatureWidth + 28);
    line(x, signatureY, x + signatureWidth, MUTED);
    label(title, x, signatureY + 5);
  });
  doc.end();
  return buffer;
}

module.exports = { renderStockRegister };

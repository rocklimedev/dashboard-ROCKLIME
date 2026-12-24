const PDFDocument = require('pdfkit');
const money = (n) =>
  Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
module.exports = async function renderCreditNote(note) {
  const pdf = new PDFDocument({
    size: 'A4',
    margin: 40,
    info: { Title: 'Credit note ' + note.number },
  });
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  const ink = '#172b46',
    accent = '#106e64';
  let y;
  function cell(text, x, width, align = 'left', height = 28) {
    pdf.text(String(text ?? ''), x, y, { width, height, ellipsis: true, align });
  }
  function header() {
    y = 42;
    pdf.font('Helvetica-Bold').fillColor(ink).fontSize(15);
    cell(note.company || 'Sales returns', 40, 310);
    cell('CREDIT NOTE', 355, 200, 'right');
    y = 82;
    pdf.fontSize(11).fillColor(accent);
    cell(note.number, 40, 350);
    cell(note.date, 390, 165, 'right');
    y = 114;
    pdf.font('Helvetica').fillColor(ink);
    cell('Customer: ' + note.customer, 40, 325);
    cell('Order: ' + note.orderNo, 365, 190, 'right');
    y = 155;
    pdf.rect(40, y - 7, 515, 25).fill(ink);
    pdf.fontSize(9).fillColor('white');
    cell('PRODUCT', 48, 216);
    cell('QTY', 265, 38, 'right');
    cell('RATE', 305, 75, 'right');
    cell('DISCOUNT', 382, 72, 'right');
    cell('CREDIT (INR)', 456, 92, 'right');
    y += 30;
  }
  header();
  for (const item of note.items) {
    if (y > 730) {
      pdf.addPage();
      header();
    }
    pdf.fontSize(10).fillColor(ink);
    cell([item.productCode, item.name].filter(Boolean).join(' / '), 48, 211);
    cell(item.quantity, 265, 38, 'right');
    cell(money(item.price), 305, 75, 'right');
    cell(
      item.discountType === 'percent' ? Number(item.discount) + '%' : money(item.discount),
      382,
      72,
      'right',
    );
    cell(money(item.total), 456, 92, 'right');
    y += 35;
    pdf
      .moveTo(40, y - 7)
      .lineTo(555, y - 7)
      .strokeColor('#dce4ec')
      .stroke();
  }
  if (y > 700) {
    pdf.addPage();
    header();
  }
  pdf.fillColor(accent).font('Helvetica-Bold').fontSize(12);
  cell('Total credit (INR)  ' + money(note.total), 180, 368, 'right');
  pdf.font('Helvetica').fontSize(10).fillColor(ink);
  pdf.text(
    [note.reason && 'Reason: ' + note.reason, note.remarks && 'Remarks: ' + note.remarks]
      .filter(Boolean)
      .join('\n'),
    40,
    y + 36,
    { width: 510 },
  );
  pdf.end();
  return { filename: 'Credit-note.pdf', buffer: await done };
};

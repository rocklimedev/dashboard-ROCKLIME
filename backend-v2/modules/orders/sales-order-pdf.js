const path = require('path');
const PDFDocument = require('pdfkit');
const { amountInWords, inr, pricingFromRecord, r2 } = require('../../lib/quotationMath');

const LOGO = path.join(__dirname, '../../assets/quotation/logo-red.png');
const MARGIN = 35;
const RED = '#e71921';
const INK = '#1a1a1a';
const MUTED = '#737373';
const RULE = '#d5d5d5';
const TERMS = [
  'Rates and discounts are as per the referenced quotation. Any change to items or quantities may affect the agreed discount.',
  'Delivery within 7–10 working days from the date of confirmed order and payment. Availability of some items is subject to stock.',
  '100% advance payment is required to process the order unless agreed otherwise in writing.',
  'Delivery and unloading charges will be borne by the buyer.',
  'Any damage at site during or after unloading will be the responsibility of the customer.',
  'Goods once sold will not be taken back or exchanged unless a manufacturing defect is established.',
  'Shade, veining and batch variation in natural stone and tiles is inherent and not a defect.',
];
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Asia/Kolkata',
});
const formatDate = (value) => value && Number.isFinite(Date.parse(value))
  ? dateFormat.format(new Date(value))
  : '';
const money = (value) => inr(r2(value), { symbol: false, decimals: r2(value) % 1 ? 2 : 0 });

function renderSalesOrderPdf(order, items, company) {
  const { customer = {}, shippingAddress = {}, quotation, assignedUser, creator } = order;
  const contact = customer || {};
  const address = shippingAddress || {};
  const salesperson = assignedUser || creator;
  const rows = items.map((item) => {
    const quantity = Number(item.quantity ?? item.qty ?? 1) || 0;
    const rate = Number(item.price ?? item.originalPrice ?? item.flatPrice) || 0;
    const gross = r2(quantity * rate);
    const discount = Number(item.discount) || 0;
    const saved = item.total != null ? Number(item.total) : NaN;
    const amount = Number.isFinite(saved) ? saved : r2(gross - (
      item.discountType === 'fixed' ? discount * quantity : gross * discount / 100
    ));
    return { item, quantity, rate, gross, amount };
  });
  const mrp = rows.reduce((sum, row) => sum + row.gross, 0);
  const goods = rows.reduce((sum, row) => sum + row.amount, 0);
  const { gstBasis } = pricingFromRecord(order);
  const savedDiscount = Number(order.extraDiscountValue) || 0;
  const discount = gstBasis === 'exclusive' ? r2(savedDiscount * (1 + (Number(order.gst) || 0) / 100)) : savedDiscount;
  const shipping = Number(order.shipping) || 0;
  const gst = gstBasis ? 0 : Number(order.gstValue) || 0;
  const subtotal = r2(goods - discount + shipping + gst);
  const final = order.finalAmount == null ? Math.round(subtotal) : Number(order.finalAmount);
  const paid = Number(order.amountPaid) || 0;

  const doc = new PDFDocument({
    size: 'A4', margin: 0, info: { Title: `Sales Order ${order.orderNo}` },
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
  const bottom = footer - 20;
  const text = (value, x, y, options = {}) => {
    const { size = 8, bold, color = INK, ...layout } = options;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color)
      .text(String(value ?? ''), x, y, layout);
  };
  const label = (value, x, y, color = MUTED) =>
    text(value.toUpperCase(), x, y, { size: 5.5, color, characterSpacing: 1.1, lineBreak: false });
  const rule = (x, y, end = right, color = RULE, weight = 0.5) =>
    doc.lineWidth(weight).moveTo(x, y).lineTo(end, y).strokeColor(color).stroke();
  const fill = (x, y, w, h, color) => doc.rect(x, y, w, h).fill(color);
  const field = ([name, value], x, y, w) => {
    label(name, x + 6, y + 6);
    text(value, x + 6, y + 15, { bold: true, width: w - 12, height: 23, ellipsis: true });
  };
  const header = () => {
    doc.image(LOGO, MARGIN + 2, 22, { fit: [88, 34], valign: 'center' });
    doc.lineWidth(0.5).moveTo(136, 21).lineTo(136, 57).strokeColor(RULE).stroke();
    text('Sales Order', 144, 33, { bold: true, size: 12 });
    text('DATE', right - 52, 42, { size: 5, color: MUTED });
    text(formatDate(order.createdAt), right - 36, 41, { bold: true, size: 7, width: 36, align: 'right' });
    rule(MARGIN, 69, right, INK, 1.4);
    rule(MARGIN, footer);
    const companyLine = [company.address, company.phone, company.website].filter(Boolean).join('  ·  ');
    text(companyLine, MARGIN, footer + 4, { width, height: 12, ellipsis: true, size: 5.5, color: MUTED });
  };
  header();
  label('Customer details', MARGIN, 95, RED);
  fill(MARGIN, 107, width, 39, '#f0f0f0');
  fill(MARGIN, 107, 1.5, 39, RED);
  const site = [address.street, address.city, address.state, address.postalCode].filter(Boolean).join(', ');
  const fields = [
    ['Customer', contact.name, 130],
    ['Contact', contact.mobileNumber || contact.phone2, 80],
    ['Site address', site, 180],
    ['Order ID', `#${order.orderNo}`, width - 390],
  ];
  let fieldX = MARGIN + 2;
  for (const [name, value, w] of fields) {
    field([name, value], fieldX, 107, w);
    fieldX += w;
  }
  const details = [
    ['Quotation ref.', quotation?.reference_number],
    ['Order date', formatDate(order.createdAt)],
    ['Expected delivery', formatDate(order.dueDate)],
    ['Salesperson', salesperson?.name || salesperson?.username],
    ['Billing name', contact.companyName || contact.name],
    ['GSTIN (if any)', contact.gstNumber],
    ['Payment terms', Number(contact.creditDays) > 0 ? `${contact.creditDays} days credit` : ''],
    ['Order status', order.status?.replace(/_/g, ' ')],
  ];
  details.forEach((entry, index) => {
    const w = width / 4;
    const x = MARGIN + index % 4 * w;
    const y = 156 + Math.floor(index / 4) * 30;
    doc.rect(x, y, w, 30).lineWidth(0.5).strokeColor(RULE).stroke();
    field(entry, x, y, w);
  });

  const columns = [
    ['#', 27], ['Product / description', 194], ['Code', 72], ['Qty', 37, 'right'],
    ['Unit', 46], ['Rate', 71, 'right'], ['Amount', width - 447, 'right'],
  ];
  const drawCells = (values, y, heading = false) => {
    let x = MARGIN;
    columns.forEach(([, w, align], index) => {
      text(values[index], x + 5, y, {
        width: w - 10,
        height: heading ? 10 : 32,
        ellipsis: true,
        align,
        bold: heading,
        color: heading ? '#ffffff' : INK,
        size: heading ? 5.6 : 8,
        characterSpacing: heading ? 0.8 : 0,
      });
      x += w;
    });
  };
  const tableHeader = (y) => {
    label('Order items', MARGIN, y, RED);
    fill(MARGIN, y + 12, width, 18, INK);
    drawCells(columns.map(([name]) => name.toUpperCase()), y + 18, true);
    return y + 30;
  };
  let y = tableHeader(227);
  const rowCount = Math.max(10, rows.length);
  for (let index = 0; index < rowCount; index++) {
    const row = rows[index];
    const rowHeight = row ? 36 : 24;
    if (y + rowHeight > bottom) {
      doc.addPage();
      header();
      y = tableHeader(86);
    }
    if (index % 2) fill(MARGIN, y, width, rowHeight, '#f5f5f5');
    if (row) {
      const { item, quantity, rate, amount } = row;
      drawCells([
        index + 1,
        [item.name || item.productName, item.description].filter(Boolean).join('\n'),
        item.productCode || item.product_code || item.companyCode,
        quantity,
        item.unit || item.uom,
        money(rate),
        money(amount),
      ], y + 4);
    }
    y += rowHeight;
  }
  rule(MARGIN, y);

  const totals = [
    ['Total MRP', mrp],
    ['Discount', mrp - goods + discount],
    ...(shipping ? [['Shipping', shipping]] : []),
    ...(gst ? [['GST', gst]] : []),
    ['Sub-total', subtotal],
    [Math.abs(final - subtotal) > 1 ? 'Order adjustment' : 'Round off', final - subtotal],
    ['Advance received', paid],
    ['Balance due', final - paid],
  ];
  const notes = order.deliveryInstructions || order.description;
  const totalsX = right - 230;
  const wordsWidth = totalsX - MARGIN - 16;
  if (y + 26 + totals.length * 18 + 48 > bottom) {
    doc.addPage();
    header();
    y = 75;
  }
  y += 26;
  label('Amount in words', MARGIN, y + 42);
  text(amountInWords(final), MARGIN, y + 52, { width: wordsWidth, height: 24, ellipsis: true });
  if (notes) {
    label(order.deliveryInstructions ? 'Delivery instructions' : 'Order notes', MARGIN, y + 79);
    text(notes, MARGIN, y + 89, { width: wordsWidth, height: 64, ellipsis: true });
  } else {
    label('Delivery instructions', MARGIN, y + 79);
  }
  for (const [name, value] of totals) {
    const bold = name === 'Balance due';
    text(name, totalsX, y + 3, { bold });
    text(money(value), totalsX + 104, y + 3, {
      bold, width: 126, align: 'right', color: name === 'Discount' ? RED : INK,
    });
    y += 18;
    if (!bold) rule(totalsX, y);
  }
  y += 15;
  fill(totalsX, y, 230, 30, RED);
  label('Order value', totalsX + 6, y + 12, '#ffffff');
  text(money(final), totalsX + 80, y + 8, {
    bold: true, size: 12, color: '#ffffff', width: 144, align: 'right',
  });

  doc.addPage();
  header();
  label('Terms & conditions', MARGIN, 85, RED);
  y = 102;
  TERMS.forEach((term, index) => {
    text(String(index + 1).padStart(2, '0'), MARGIN, y + 2, { color: RED, bold: true, size: 7 });
    text(term, MARGIN + 40, y + 2, { width: width - 40, size: 7.5 });
    y = doc.y + 5;
    rule(MARGIN, y);
    y += 5;
  });
  y += 64;
  const signatureWidth = (width - 44) / 3;
  ['Prepared by', 'Customer acceptance', `For ${company.brandName || company.name || 'Chhabra Marble'}`]
    .forEach((name, index) => {
      const x = MARGIN + index * (signatureWidth + 22);
      rule(x, y, x + signatureWidth, MUTED);
      label(name, x, y + 6);
    });
  doc.end();
  return buffer;
}

module.exports = { renderSalesOrderPdf };

const path = require('path');
const PDFDocument = require('pdfkit');
const { DeliveryChallan, OrderDispatch, sequelize } = require('../../models');
const { getSetting } = require('../settings/settings.service');
const { dispatchGatePassData } = require('./gate-pass');

const logo = path.join(__dirname, '../../assets/quotation/logo-red.png');
const formatDate = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});
const formatDateTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});
const date = (value, formatter) =>
  value && Number.isFinite(Date.parse(value)) ? formatter.format(new Date(value)) : null;
const join = (values, separator = ', ') =>
  values.filter((value) => value && value !== '--').join(separator);

function requireDelivered(dispatch) {
  if (!dispatch) throw Object.assign(new Error('Dispatch not found.'), { status: 404 });
  if (dispatch.status !== 'DELIVERED') {
    throw Object.assign(new Error('Confirm delivery before generating a delivery challan.'), {
      status: 409,
    });
  }
}

async function getDeliveryChallan(dispatch) {
  requireDelivered(dispatch);
  const dispatchId = dispatch.id;
  const existing = await DeliveryChallan.findByPk(dispatchId);
  if (existing) return existing;

  const [{ customer, ship, invoiceNo, quotationRef, issuedBy, lines }, company] = await Promise.all(
    [dispatchGatePassData(dispatchId, dispatch), getSetting('company')],
  );
  return sequelize.transaction(async (transaction) => {
    const current = await OrderDispatch.findByPk(dispatchId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    requireDelivered(current);
    const saved = await DeliveryChallan.findByPk(dispatchId, { transaction });
    if (saved) return saved;
    const reference = current.orderId ? current.orderNo : quotationRef || current.orderNo;
    const challanNo = `DC-${current.orderId ? 'O' : 'Q'}-${reference}-${current.dispatchNumber}`;
    return DeliveryChallan.create(
      {
        dispatchId,
        challanNo,
        document: {
          consignee: join(
            [...new Set([customer?.companyName, customer?.name, customer?.displayName])],
            '\n',
          ),
          contact: customer?.mobileNumber || customer?.phone2,
          address: join([ship?.street, ship?.city, ship?.state, ship?.postalCode]),
          invoiceNo,
          reference,
          vehicle: current.vehicleNo,
          driver: join([current.driverName, current.driverPhone], ' / '),
          dispatchDate: current.dispatchDate,
          deliveryDate: current.deliveredAt,
          receivedBy: current.receivedBy,
          dispatchedBy: issuedBy,
          note: current.deliveryNote,
          lines,
          companyFooter: join([company.address, company.phone, company.website], '  /  '),
        },
      },
      { transaction },
    );
  });
}

async function renderDeliveryChallan({ challanNo, document: data }) {
  const pdf = new PDFDocument({
    size: 'A4',
    margin: 0,
    info: { Title: `Delivery Challan ${challanNo}` },
  });
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  const margin = 36;
  const width = pdf.page.width - margin * 2;
  const red = '#e71921';
  const ink = '#191919';
  const gray = '#616161';
  const rule = '#cccccc';
  let y = 0;
  const print = (value, x, top, span, options = {}) => {
    const { size = 9, color = ink, bold = false, ...layout } = options;
    pdf
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(size)
      .fillColor(color);
    pdf.text(String(value ?? '-'), x, top, { width: span, ...layout });
  };
  const label = (value, x, top, span, color = gray) =>
    print(value, x, top, span, { size: 7, bold: true, color, characterSpacing: 0.7 });
  const row = (fields, height, shaded = false) => {
    const span = width / fields.length;
    if (shaded) {
      pdf.rect(margin, y, width, height).fill('#f1f1f1');
      pdf.rect(margin, y, 1, height).fill(red);
    }
    fields.forEach(([name, value], i) => {
      const x = margin + i * span;
      if (!shaded) pdf.rect(x, y, span, height).lineWidth(0.45).stroke(rule);
      label(name, x + 6, y + 6, span - 12);
      print(value || '-', x + 6, y + 17, span - 12, { height: height - 19, ellipsis: true });
    });
    y += height;
  };
  const columns = [
    ['#', 25],
    ['DESCRIPTION OF GOODS', 247],
    ['CODE', 86],
    ['QTY', 55],
    ['REMARKS', width - 413],
  ];
  const header = () => {
    pdf.image(logo, margin, 24, { fit: [90, 32], valign: 'center' });
    print('Delivery Challan', margin + 108, 28, 180, { size: 15, bold: true });
    print(challanNo, margin + 295, 26, width - 295, { align: 'right', bold: true });
    print(date(data.deliveryDate, formatDate), margin + 295, 46, width - 295, { align: 'right' });
    pdf
      .moveTo(margin, 68)
      .lineTo(margin + width, 68)
      .lineWidth(2)
      .stroke(ink);
    y = 92;
  };
  const tableHeader = () => {
    label('GOODS DISPATCHED', margin, y, width, red);
    y += 13;
    pdf.rect(margin, y, width, 20).fill(ink);
    let x = margin;
    for (const [name, span] of columns) {
      label(name, x + 5, y + 7, span - 10, '#ffffff');
      x += span;
    }
    y += 20;
  };
  const footer = () => {
    const footerY = pdf.page.height - 31;
    pdf
      .moveTo(margin, footerY)
      .lineTo(margin + width, footerY)
      .lineWidth(0.5)
      .stroke(rule);
    print(data.companyFooter, margin, footerY + 6, width - 30, { size: 7, color: gray });
  };
  header();
  label('CONSIGNEE', margin, y, width, red);
  y += 12;
  row(
    [
      ['DELIVER TO', data.consignee],
      ['CONTACT', data.contact],
      ['SITE ADDRESS', data.address],
    ],
    54,
    true,
  );
  y += 12;
  row(
    [
      ['INVOICE REF.', data.invoiceNo],
      ['ORDER / QUOTATION REF.', data.reference],
      ['VEHICLE NO.', data.vehicle],
      ['DRIVER / CONTACT', data.driver],
    ],
    42,
  );
  row(
    [
      ['DISPATCH DATE & TIME', date(data.dispatchDate, formatDateTime)],
      ['CHALLAN NO.', challanNo],
      ['NO. OF PACKAGES', null],
    ],
    40,
  );
  y += 14;
  tableHeader();
  data.lines.forEach((line, index) => {
    const cells = [index + 1, line.name, line.code, line.quantity, line.remarks];
    pdf.font('Helvetica').fontSize(9);
    const height = Math.min(
      180,
      Math.max(
        22,
        ...cells.map(
          (value, i) =>
            pdf.heightOfString(String(value || '-'), { width: columns[i][1] - 10 }) + 10,
        ),
      ),
    );
    if (y + height > 760) {
      footer();
      pdf.addPage();
      header();
      tableHeader();
    }
    if (index % 2 === 0) pdf.rect(margin, y, width, height).fill('#f5f5f5');
    let x = margin;
    cells.forEach((value, i) => {
      const span = columns[i][1];
      print(value === '' ? '-' : value, x + 5, y + 5, span - 10, {
        height: height - 9,
        ellipsis: true,
      });
      x += span;
    });
    y += height;
    pdf
      .moveTo(margin, y)
      .lineTo(margin + width, y)
      .lineWidth(0.35)
      .stroke(rule);
  });
  if (y > 525) {
    footer();
    pdf.addPage();
    header();
  }
  y += 17;
  row([['DELIVERY NOTE', data.note]], 48, true);
  y += 14;
  row(
    [
      ['TOTAL PACKAGES', null],
      ['TOTAL QUANTITY', data.lines.reduce((sum, line) => sum + line.quantity, 0)],
      ['RECEIVED DATE & TIME', date(data.deliveryDate, formatDateTime)],
      ['RECEIVED BY (NAME)', data.receivedBy],
    ],
    42,
  );
  const signatureY = 748;
  ['PREPARED BY', 'DISPATCHED BY', 'RECEIVED BY'].forEach((title, index) => {
    const span = width / 3;
    const x = margin + index * span;
    const names = [null, data.dispatchedBy, data.receivedBy];
    if (names[index])
      print(names[index], x, signatureY - 14, span - 18, { height: 12, ellipsis: true });
    pdf
      .moveTo(x, signatureY)
      .lineTo(x + span - 18, signatureY)
      .lineWidth(0.5)
      .stroke(rule);
    label(title, x, signatureY + 6, span - 18);
  });
  footer();
  pdf.end();
  return done;
}

module.exports = { getDeliveryChallan, renderDeliveryChallan };

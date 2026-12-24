const { readChange, applyChange } = require('./gate-pass-changes');
const path = require('path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { getSetting } = require('../settings/settings.service');
const {
  gatePassMovement,
  gatePassItems,
  gatePassSnapshot,
  gatePassProducts,
} = require('./gate-pass-data');

const LOGO = path.join(__dirname, '../../assets/quotation/logo-red.png');
const MARGIN = 36;
const INK = '#1a1a1a';
const MUTED = '#737373';
const RULE = '#cccccc';
const RED = '#e71921';
const INSTRUCTIONS =
  'Material listed above may leave the premises only against this signed gate pass. For returnable items, the same gate pass must be produced at the time of return and closed by the store in-charge. Security must verify the item count against this pass before allowing the vehicle to exit.';
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  timeZone: 'Asia/Kolkata',
});
const timeFormat = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});
const formatDate = (value) =>
  value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '';
const formatTimeOut = (value) =>
  formatDate(value) ? `${formatDate(value)} · ${timeFormat.format(new Date(value))}` : '';

function gatePassLink(dispatch) {
  const { signShare } = require('../../lib/shareToken');
  const base = (
    process.env.PUBLIC_BACKEND_URL || `http://localhost:${process.env.PORT || 5050}`
  ).replace(/\/+$/, '');
  const t = dispatch.source === 'manual' ? 'manual-gp' : 'gp';
  return `${base}/api/public/gp/${signShare({ t, id: dispatch.id }, 365 * 8)}.pdf`;
}

async function dispatchGatePassData(dispatchId, existingDispatch) {
  const {
    OrderDispatch,
    Order,
    Customer,
    Address,
    Product,
    TaxInvoice,
    Quotation,
    User,
  } = require('../../models');
  const record = existingDispatch || (await OrderDispatch.findByPk(dispatchId));
  if (!record) throw Object.assign(new Error('Dispatch not found'), { status: 404 });
  const dispatch = record.toJSON();
  const snapshot = gatePassSnapshot(dispatch.documentSnapshot);
  const order = dispatch.orderId ? await Order.findByPk(dispatch.orderId) : null;
  const quotationId = dispatch.quotationId || order?.quotationId;
  const quote =
    quotationId && (!dispatch.quotationRef || (!order && !snapshot?.quotation))
      ? await Quotation.findByPk(quotationId, {
          attributes: ['reference_number', 'customerId', 'shipTo'],
        })
      : null;
  const customerId = order?.createdFor || snapshot?.quotation?.customerId || quote?.customerId;
  const shipTo = order?.shipTo || snapshot?.quotation?.shipTo || quote?.shipTo;
  const [customer, ship, invoice, by, products] = await Promise.all([
    customerId
      ? Customer.findByPk(customerId, {
          attributes: ['name', 'mobileNumber', 'phone2', 'companyName'],
        })
      : null,
    shipTo ? Address.findByPk(shipTo) : null,
    TaxInvoice
      ? TaxInvoice.findOne({
          where: { dispatchId, status: 'ISSUED' },
          attributes: ['invoiceNo'],
        }).catch(() => null)
      : null,
    dispatch.dispatchedBy
      ? User.findByPk(dispatch.dispatchedBy, {
          attributes: ['name', 'username'],
        })
      : null,
    gatePassProducts(Product, [dispatch]),
  ]);
  return {
    dispatch,
    customer: snapshot?.customer || customer,
    ship: snapshot?.shipTo || ship,
    invoiceNo: invoice?.invoiceNo,
    quotationRef: dispatch.quotationRef || quote?.reference_number,
    issuedBy: by?.name || by?.username,
    lines: gatePassItems(dispatch, snapshot, products),
  };
}

async function getGatePass(id, { original = false } = {}) {
  const { getManualPass } = require('./manual-gate-pass');
  if (id.startsWith('manual-')) return getManualPass(id.slice(7));
  const { dispatch, lines, invoiceNo, ...context } = await dispatchGatePassData(id);
  return applyChange(
    {
      ...gatePassMovement(dispatch, context),
      id,
      source: 'dispatch',
      orderId: dispatch.orderId,
      quotationId: dispatch.quotationId,
      status: dispatch.status,
      deliveredAt: dispatch.deliveredAt,
      receivedBy: dispatch.receivedBy,
      lrNumber: dispatch.lrNumber || dispatch.trackingNumber,
      ewayBillNo: dispatch.ewayBillNo,
      invoiceNo,
      remarks: dispatch.remarks,
      items: lines,
      totalQuantity: Number(dispatch.totalQuantity) || 0,
      printLink: gatePassLink(dispatch),
      uploaded:
        dispatch.gatePassLink && !dispatch.gatePassLink.includes('/public/gp/')
          ? dispatch.gatePassLink
          : null,
    },
    original ? null : await readChange(id),
  );
}

async function buildGatePass(id, source) {
  const [company, data] = await Promise.all([
    getSetting('company'),
    source === 'manual'
      ? require('./manual-gate-pass').getManualPass(id)
      : dispatchGatePassData(id),
  ]);
  if (source === 'manual') {
    return renderGatePass({
      company,
      dispatch: data,
      movement: data,
      lines: data.items,
      link: data.printLink,
    });
  }
  const change = await readChange(id);
  if (change) {
    data.movement = applyChange(gatePassMovement(data.dispatch, data), change);
    data.lines = data.movement.items;
    data.dispatch = { ...data.dispatch, ...data.movement };
  }
  return renderGatePass({ company, ...data, link: gatePassLink(data.dispatch) });
}

async function renderGatePass({
  company = {},
  dispatch,
  customer,
  ship,
  invoiceNo,
  quotationRef,
  issuedBy,
  lines = [],
  link,
  movement,
}) {
  const move = movement || gatePassMovement(dispatch, { customer, ship, issuedBy, quotationRef });
  const qr = link ? await QRCode.toBuffer(link, { margin: 4, width: 240 }).catch(() => null) : null;
  const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: `Gate Pass ${move.gpNo}` } });
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const right = doc.page.width - MARGIN;
  const width = right - MARGIN;
  const footer = doc.page.height - 29;
  const bottom = footer - 18;
  const text = (value, x, y, options = {}) => {
    const { size = 8, bold, color = INK, ...layout } = options;
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(size)
      .fillColor(color)
      .text(String(value ?? ''), x, y, layout);
  };
  const label = (value, x, y, color = MUTED) =>
    text(value.toUpperCase(), x, y, { size: 5.5, color, characterSpacing: 1, lineBreak: false });
  const rule = (x, y, end = right, color = RULE, weight = 0.5) =>
    doc.lineWidth(weight).moveTo(x, y).lineTo(end, y).strokeColor(color).stroke();
  const fill = (x, y, w, h, color) => doc.rect(x, y, w, h).fill(color);
  const box = (x, y, w, h) => doc.rect(x, y, w, h).lineWidth(0.5).strokeColor(RULE).stroke();
  const field = ([key, value], x, y, w, height) => {
    label(key, x + 6, y + 5);
    text(value, x + 6, y + 12, {
      width: w - 12,
      height: height - 12,
      size: 7,
      bold: true,
      ellipsis: true,
    });
  };
  const pageHeader = () => {
    doc.image(LOGO, MARGIN + 2, 22, { fit: [88, 34], valign: 'center' });
    doc.lineWidth(0.5).moveTo(136, 21).lineTo(136, 57).strokeColor(RULE).stroke();
    text('Gate Pass', 144, 29, { bold: true, size: 12 });
    text('Material movement authorisation', 144, 45, { size: 6, color: MUTED });
    const headerFields = [
      ['GATE PASS NO.', move.gpNo],
      ['DATE', formatDate(move.timeOut)],
    ];
    headerFields.forEach(([key, value], index) => {
      const valueWidth = doc.font('Helvetica-Bold').fontSize(7).widthOfString(value);
      text(key, right - valueWidth - 52, 31 + 10 * index, {
        width: 48,
        align: 'right',
        color: MUTED,
        size: 5,
      });
      const fieldWidth = Math.max(118, valueWidth + 2);
      text(value, right - fieldWidth, 30 + 10 * index, {
        width: fieldWidth,
        align: 'right',
        bold: true,
        size: 7,
      });
    });
    rule(MARGIN, 69, right, INK, 1.4);
    rule(MARGIN, footer);
    text(
      [company.address, company.phone, company.website].filter(Boolean).join('  ·  '),
      MARGIN,
      footer + 4,
      { width, height: 11, ellipsis: true, size: 5.5, color: MUTED },
    );
  };
  pageHeader();

  const quarter = width / 4;
  const typeWidth = (width - quarter) / 2;
  fill(MARGIN, 84, quarter, 26, INK);
  label('Gate pass type', MARGIN + 6, 94, '#fff');
  [
    ['Returnable', 'RETURNABLE'],
    ['Non-returnable', 'NON_RETURNABLE'],
  ].forEach(([title, type], index) => {
    const x = MARGIN + quarter + index * typeWidth;
    box(x, 84, typeWidth, 26);
    const checkX = x + typeWidth / 2 - (index ? 47 : 35);
    doc.rect(checkX, 94, 6, 6).lineWidth(0.8).strokeColor(INK).stroke();
    if (move.type === type) {
      doc
        .moveTo(checkX + 1, 97)
        .lineTo(checkX + 2.5, 99)
        .lineTo(checkX + 5.5, 95)
        .lineWidth(0.8)
        .strokeColor(INK)
        .stroke();
    }
    text(title.toUpperCase(), checkX + 12, 93, { bold: true });
  });

  label('Movement details', MARGIN, 132, RED);
  fill(MARGIN, 143, width, 32, '#f0f0f0');
  fill(MARGIN, 143, 2, 32, RED);
  let movementX = MARGIN;
  for (const [key, value, fieldWidth] of [
    ['Issued to', move.issuedTo, 116],
    ['Company / site', move.destination, 190],
    ['Contact', move.contact, 91],
    ['Reference', move.reference, width - 397],
  ]) {
    field([key, value], movementX, 143, fieldWidth, 32);
    movementX += fieldWidth;
  }
  [
    ['Date & time out', formatTimeOut(move.timeOut)],
    ['Expected return', formatDate(move.expectedReturn)],
    ['Vehicle no.', move.vehicleNo],
    ['Driver / carrier', move.driverCarrier],
    ['Purpose', move.purpose],
    ['Authorised by', move.authorisedBy],
    ['Department / store', move.department],
    ['Actual return date', formatDate(move.actualReturn)],
  ].forEach((entry, index) => {
    const x = MARGIN + (index % 4) * quarter;
    const y = 193 + Math.floor(index / 4) * 30;
    box(x, y, quarter, 30);
    field(entry, x, y, quarter, 30);
  });

  const columns = [
    ['#', 28],
    ['Item description', 210],
    ['Code', 82],
    ['Qty', 33, 'right'],
    ['Unit', 45],
    ['Remarks', width - 398],
  ];
  const drawCells = (values, y, height, heading = false) => {
    let x = MARGIN;
    columns.forEach(([, w, align], index) => {
      text(values[index], x + 6, y, {
        width: w - 12,
        height,
        align,
        ellipsis: true,
        bold: heading,
        size: heading ? 5.5 : 8,
        color: heading ? '#fff' : INK,
        characterSpacing: heading ? 0.8 : 0,
      });
      x += w;
    });
  };
  const tableHeader = (y) => {
    label('Items leaving premises', MARGIN, y, RED);
    fill(MARGIN, y + 11, width, 19, INK);
    drawCells(
      columns.map(([title]) => title.toUpperCase()),
      y + 17,
      9,
      true,
    );
    return y + 30;
  };
  let y = tableHeader(264);
  let continued = false;
  for (let index = 0; index < Math.max(lines.length, 10); index++) {
    const item = lines[index];
    const rowHeight =
      item && (item.name?.length > 50 || item.name?.includes('\n') || item.remarks?.length > 30)
        ? 30
        : 20;
    if (y + rowHeight > bottom) {
      doc.addPage();
      continued = true;
      pageHeader();
      y = tableHeader(85);
    }
    if (index % 2) fill(MARGIN, y, width, rowHeight, '#f5f5f5');
    if (item) {
      drawCells(
        [
          index + 1,
          item.name,
          item.code,
          Number(item.quantity).toLocaleString('en-IN'),
          item.unit || 'pcs',
          item.remarks,
        ],
        y + 5,
        rowHeight - 5,
      );
    }
    y += rowHeight;
  }
  rule(MARGIN, y);

  const referenceNote = [
    quotationRef && quotationRef !== move.reference && `Quotation ${quotationRef}`,
    invoiceNo && `Invoice ${invoiceNo}`,
    (dispatch.lrNumber || dispatch.trackingNumber) &&
      `LR ${dispatch.lrNumber || dispatch.trackingNumber}`,
    dispatch.ewayBillNo && `E-way bill ${dispatch.ewayBillNo}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const notes = [referenceNote, dispatch.remarks].filter(Boolean).join('\n');
  if (y + 152 > bottom) {
    doc.addPage();
    continued = true;
    pageHeader();
    y = 82;
  }
  y += 21;
  fill(MARGIN, y, width, 32, '#f0f0f0');
  fill(MARGIN, y, 2, 32, RED);
  text(INSTRUCTIONS, MARGIN + 7, y + 6, { width: width - 14, height: 23, size: 7 });
  if (notes)
    text(notes, MARGIN, y + 39, {
      width: width - (qr ? 76 : 0),
      height: 39,
      ellipsis: true,
      size: 7,
    });
  if (qr) {
    doc.image(qr, right - 56, y + 34, { width: 56 });
    text('Scan to verify', right - 56, y + 90, {
      width: 56,
      align: 'center',
      size: 5.5,
      color: MUTED,
    });
  }
  const signatureY = continued ? y + 108 : Math.max(y + 108, 621);
  const signatureWidth = (width - 66) / 4;
  [
    ['Issued by (store)', issuedBy],
    ['Authorised signatory'],
    ['Security check'],
    ['Receiver', dispatch.receivedBy],
  ].forEach(([title, name], index) => {
    const x = MARGIN + index * (signatureWidth + 22);
    text(name, x, signatureY - 12, { width: signatureWidth, height: 10, ellipsis: true, size: 7 });
    rule(x, signatureY, x + signatureWidth, MUTED);
    label(title, x, signatureY + 5);
  });
  doc.end();
  return {
    buffer: await done,
    filename: `GatePass-${move.gpNo.replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`,
  };
}

module.exports = { buildGatePass, getGatePass, gatePassLink, renderGatePass, dispatchGatePassData };

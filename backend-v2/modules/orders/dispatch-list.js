const { documentLayout, enrichQuotation } = require('../quotations/quotation-pdf');
const {
  makeDoc,
  text,
  heightOf,
  label,
  rule,
  pageTitle,
  tableHead,
  loadImage,
  A4,
  M,
  TOP,
  CONTENT_W: W,
  RED,
  MUTED,
  LOGO_RED,
  fmtDate,
  money,
} = documentLayout;

async function buildDispatchList(order) {
  const { OrderDispatch } = require('../../models');
  const { pickLines } = require('./pick-list');
  const { creditedDispatches } = require('./quotation-dispatch.controller');
  const { getSetting } = require('../settings/settings.service');
  const [lines, own, credited, company] = await Promise.all([
    pickLines(order),
    OrderDispatch.findAll({ where: { orderId: order.id } }),
    creditedDispatches(order),
    getSetting('company'),
  ]);
  const { customer, shipTo, productInfo } = await enrichQuotation(
    { customerId: order.createdFor, shipTo: order.shipTo },
    lines,
  );
  const history = own
    .concat(credited)
    .sort((a, b) => new Date(a.dispatchDate) - new Date(b.dispatchDate));
  return renderDispatchList({ order, lines, customer, shipTo, productInfo, company, history });
}

async function renderDispatchList({
  order,
  lines,
  customer,
  shipTo,
  productInfo = {},
  company = {},
  history,
}) {
  const images = new Map();
  for (let i = 0; i < lines.length; i += 8) {
    await Promise.all(
      lines.slice(i, i + 8).map(async ({ productId }) => {
        const url = productInfo[productId]?.image;
        if (url) images.set(productId, await loadImage(url));
      }),
    );
  }
  const doc = makeDoc();
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const ref = 'Order #' + order.orderNo;
  const brand = company.brandName || company.name || 'CM Trading';
  const bottom = A4.h - 54;
  const sum = (key) => lines.reduce((n, line) => n + Number(line[key] || 0), 0);
  const join = (...parts) => parts.filter(Boolean).join(' · ');
  const one = (value, x, y, width, opts = {}) =>
    text(doc, value, x, y, { width, size: 8, lineBreak: false, ellipsis: true, ...opts });
  let y = TOP;
  try {
    doc.image(LOGO_RED, M, y, { height: 32 });
  } catch {
    one(brand, M, y, 220, { size: 16, bold: true, color: RED });
  }
  one('Dispatch list', M + W - 240, y - 2, 240, { size: 19, bold: true, align: 'right' });
  one(ref, M + W - 240, y + 25, 240, { bold: true, align: 'right' });
  label(doc, 'Internal use only', M, y + 43, { color: RED });
  one(join(fmtDate(new Date()), order.status?.replaceAll('_', ' ')), M + W - 260, y + 42, 260, {
    align: 'right',
    color: MUTED,
  });
  rule(doc, y + 60, { color: RED, w: 1 });
  y += 76;
  label(doc, 'Customer / delivery site', M, y);
  label(doc, 'Due date', M + 362, y, { width: W - 362, align: 'right' });
  one(join(customer?.name, customer?.mobileNumber) || '—', M, y + 13, 350, {
    bold: true,
    size: 10,
  });
  one(fmtDate(order.dueDate) || '—', M + 362, y + 13, W - 362, { align: 'right', bold: true });
  const address = [shipTo?.street, shipTo?.city, shipTo?.state, shipTo?.postalCode]
    .filter(Boolean)
    .join(', ');
  y += 30;
  if (address) {
    text(doc, address, M, y, { width: W, size: 8, color: MUTED });
    y = doc.y + 4;
  }
  y += 10;
  const metrics = [
    ['Ordered', sum('ordered')],
    ['Sent', sum('dispatched')],
    ['Pending', sum('needed')],
    ['Reserved', sum('reserved')],
    ['Waiting', lines.reduce((n, l) => n + Math.max(0, l.needed - l.reserved), 0)],
  ];
  doc.rect(M, y, W, 46).fill('#f5f3f1');
  metrics.forEach(([title, value], i) => {
    const x = M + (i * W) / metrics.length + 10;
    label(doc, title, x, y + 9);
    one(value, x, y + 20, 90, { bold: true, size: 14, color: i === 2 ? RED : undefined });
  });
  y += 66;

  function nextPage() {
    doc.addPage();
    y = TOP;
  }
  function table(title, headers, rows) {
    let x = M;
    const cols = headers.map(([label, w, align]) => {
      const col = { label, x, w, align };
      x += w;
      return col;
    });
    function heading() {
      y = pageTitle(doc, y, { title, right: ref }) + 5;
      y = tableHead(doc, y, cols);
    }
    rows.forEach(({ cells, image, check }, index) => {
      const h = Math.max(
        image || check ? 48 : 32,
        ...cells.map(
          (value, i) =>
            heightOf(doc, String(value), cols[i].w - 9, { size: 8, bold: i === 0 }) + 17,
        ),
      );
      const continued = y + h + (index === 0 ? 55 : 0) > bottom;
      if (continued) nextPage();
      if (!index || continued) heading();
      if (image)
        doc.image(image, M + 2, y + 6, { fit: [36, 36], align: 'center', valign: 'center' });
      else if (cols[0].label === 'Item')
        one(String(index + 1).padStart(2, '0'), M + 3, y + 9, 35, { color: MUTED });
      cells.forEach((value, i) => {
        const c = cols[i];
        text(doc, value, c.x + 3, y + 9, {
          width: c.w - 9,
          size: 8,
          align: c.align,
          bold: i === 0 || c.label === 'Pending',
          color: c.label === 'Pending' && Number(value) > 0 ? RED : undefined,
        });
      });
      if (check)
        doc
          .rect(M + W - 17, y + 12, 10, 10)
          .lineWidth(0.6)
          .strokeColor(MUTED)
          .stroke();
      y += h;
      rule(doc, y);
    });
    y += 20;
  }
  table(
    'Order products',
    [
      ['Item', 43],
      ['Product / code', 155],
      ['Ordered', 49, 'right'],
      ['Sent', 37, 'right'],
      ['Pending', 50, 'right'],
      ['Reserved / godown', W - 370],
      ['Check', 36],
    ],
    lines.map((l) => {
      const info = productInfo[l.productId] || {};
      const code = join(
        info.brand,
        info.companyCode,
        l.code !== info.companyCode && l.code,
        info.size,
        info.finish,
      );
      const waiting = Math.max(0, l.needed - l.reserved);
      return {
        image: images.get(l.productId),
        check: l.needed > 0,
        cells: [
          '',
          [l.name, code].filter(Boolean).join('\n'),
          l.ordered,
          l.dispatched,
          l.needed,
          [l.reservedAt, waiting ? waiting + ' waiting' : '', !l.needed ? 'Complete' : '']
            .filter(Boolean)
            .join('\n'),
        ],
      };
    }),
  );
  table(
    'Dispatch history',
    [
      ['Batch / date', 95],
      ['Status', 86],
      ['Units', 42, 'right'],
      ['Transport / tracking', W - 305],
      ['Amount (INR)', 82, 'right'],
    ],
    history.map((d) => {
      const items = Array.isArray(d.items) ? d.items : [];
      const units = items.reduce((n, i) => n + Number(i.quantity || 0), 0);
      const transport = [
        join(d.carrier, d.trackingNumber),
        join(d.vehicleNo, d.driverName, d.driverPhone),
      ]
        .filter(Boolean)
        .join('\n');
      return {
        cells: [
          (d.sourceQuotationDispatch ? 'Quote ' : '') +
            '#' +
            d.dispatchNumber +
            '\n' +
            fmtDate(d.dispatchDate),
          [d.status, fmtDate(d.deliveredAt)].filter(Boolean).join('\n'),
          units,
          transport || '—',
          d.sourceQuotationDispatch ? 'Shared' : money(d.totalAmount),
        ],
      };
    }),
  );
  if (!history.length) {
    if (y + 52 > bottom) nextPage();
    y = pageTitle(doc, y, { title: 'Dispatch history', right: ref }) + 10;
    one('No dispatches recorded yet.', M, y, W, { color: MUTED });
    y += 24;
  }
  if (y + 70 > bottom) nextPage();
  one('Order value (INR)   ' + money(order.finalAmount), M, y, W, {
    align: 'right',
    bold: true,
    size: 10,
  });
  y += 46;
  ['Picked by', 'Checked by', 'Released by'].forEach((name, i) => {
    const x = M + (i * W) / 3;
    rule(doc, y, { x1: x, x2: x + W / 3 - 18 });
    label(doc, name, x, y + 7);
  });
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    rule(doc, A4.h - 38);
    one(join(brand, ref, 'Internal dispatch list', customer?.name), M, A4.h - 30, W - 60, {
      size: 6.5,
    });
    one(i + 1 + ' / ' + count, M + W - 55, A4.h - 30, 55, { align: 'right', size: 6.5 });
  }
  doc.end();
  return done;
}
module.exports = { buildDispatchList, renderDispatchList };

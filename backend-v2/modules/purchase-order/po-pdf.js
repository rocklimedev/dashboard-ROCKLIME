const {
  configuredDocumentExportFilename: documentExportFilename,
} = require('../../lib/documentExportFilename');
// Purchase order PDF in the Chhabra Marble format (same look as the quotation).
//
//   buildPoPdf(poId)        → { buffer, filename }
//   renderPoPdf(data)       → { buffer, filename }   (no database; used by the sample script)
//
// Purchase order with discounted items, freight and totals.
const path = require('path');
const PDFDocument = require('pdfkit');
const { poTotals } = require('../../lib/poMath');
const { amountInWords, inr } = require('../../lib/quotationMath');
const { getSetting } = require('../settings/settings.service');
const { withPoCatalogue, poCatalogueLabel } = require('./po-catalogue');
const { drawCataloguePo } = require('./po-catalogue-pdf');

const ASSETS = path.join(__dirname, '../../assets');
const LOGO_RED = path.join(ASSETS, 'quotation/logo-red.png');
const A4 = { w: 595.28, h: 841.89 };
const M = 40;
const W = A4.w - M * 2;
const INK = '#1a1a1a';
const MUTED = '#8a8a8a';
const RULE = '#e2e2e2';
const RED = '#D7232F';
const BOTTOM = A4.h - 64;

const fmtDate = (d) =>
  d
    ? new Date(d).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      })
    : '—';
const money = (v) => inr(v);
const whole = (v) => inr(Math.round(Number(v) || 0), { decimals: 0 });

async function loadPo(poId) {
  const m = require('../../models');
  const po = await m.PurchaseOrder.findByPk(poId);
  if (!po) throw Object.assign(new Error('Purchase order not found'), { status: 404 });
  const PoItem = require('./models/po-item.model');
  const doc = await PoItem.findOne({ poId: po.id }).lean();
  const [vendor, creator, warehouse] = await Promise.all([
    m.Vendor.findByPk(po.vendorId),
    po.userId
      ? m.User.findByPk(po.userId, { attributes: ['name', 'username', 'mobileNumber'] })
      : null,
    po.warehouseId && m.Warehouse
      ? m.Warehouse.findByPk(po.warehouseId)
      : m.Warehouse
        ? m.Warehouse.findOne({ where: { isDefault: true } })
        : null,
  ]);
  const items = await withPoCatalogue(doc?.items || [], m);
  return {
    po: po.toJSON(),
    items,
    vendor: vendor?.toJSON() || {},
    creator: creator?.toJSON() || null,
    warehouse: warehouse?.toJSON?.() || null,
  };
}

async function buildPoPdf(poId, exportOptions = {}) {
  const [data, company, purchase] = await Promise.all([
    loadPo(poId),
    getSetting('company'),
    getSetting('purchase'),
  ]);
  return renderPoPdf({ ...data, company, purchase, exportOptions });
}

async function buildGrnPdf(poId, receiptId) {
  const m = require('../../models');
  const receipt = await m.GoodsReceipt.findOne({
    where: { id: receiptId, poId },
    include: [{ model: m.GoodsReceiptItem, as: 'items' }],
  });
  if (!receipt) throw Object.assign(new Error('Receipt not found'), { status: 404 });
  const [vendor, warehouse, creator, company] = await Promise.all([
    receipt.vendorId && m.Vendor.findByPk(receipt.vendorId),
    m.Warehouse.findByPk(receipt.warehouseId),
    receipt.userId && m.User.findByPk(receipt.userId, { attributes: ['name', 'username'] }),
    getSetting('company'),
  ]);
  return renderPoPdf({
    receipt,
    po: { poNumber: receipt.poNumber, notes: receipt.notes },
    items: receipt.items,
    vendor: vendor || {},
    warehouse,
    creator,
    company,
  });
}

async function renderPoPdf({
  receipt,
  po,
  items,
  vendor = {},
  creator,
  warehouse,
  company,
  purchase = {},
  exportOptions = {},
}) {
  const hidden = new Set(Array.isArray(exportOptions?.hidden) ? exportOptions.hidden : []);
  const brand = company.brandName || company.name || '';
  const t = receipt ? { lines: items } : poTotals({ items, freight: Number(po.freight) || 0 });
  const ref = receipt?.grnNo || po.poNumber || 'PO';
  const title = receipt ? 'Goods receipt note' : 'Purchase order';

  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    bufferPages: true,
    info: { Title: `${title} ${ref}` },
  });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const finish = async () => {
    doc.end();
    return {
      buffer: await done,
      filename: receipt
        ? `${ref.replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`
        : await documentExportFilename({
            documentType: 'purchase',
            customerName: vendor.vendorName || vendor.name,
            documentNumber: ref,
            date: po.orderDate || po.createdAt,
          }),
      totals: t,
    };
  };
  doc.registerFont('R', path.join(ASSETS, 'fonts/Inter-Regular.otf'));
  doc.registerFont('B', path.join(ASSETS, 'fonts/Inter-SemiBold.otf'));
  const text = (s, x, y, o = {}) =>
    doc
      .font(o.bold ? 'B' : 'R')
      .fontSize(o.size || 9)
      .fillColor(o.color || INK)
      .text(String(s ?? ''), x, y, {
        width: o.width,
        align: o.align,
        lineBreak: o.lineBreak !== false,
        characterSpacing: o.spacing || 0,
        ellipsis: o.ellipsis,
        height: o.height,
      });
  const label = (s, x, y, o = {}) =>
    text(String(s).toUpperCase(), x, y, {
      size: o.size || 6.5,
      color: o.color || MUTED,
      spacing: 0.9,
      width: o.width,
      align: o.align,
      lineBreak: false,
    });
  const rule = (y, o = {}) =>
    doc
      .moveTo(o.x1 ?? M, y)
      .lineTo(o.x2 ?? M + W, y)
      .lineWidth(o.w || 0.5)
      .strokeColor(o.color || RULE)
      .stroke();
  const hOf = (s, width, size = 8.5, bold = false) =>
    doc
      .font(bold ? 'B' : 'R')
      .fontSize(size)
      .heightOfString(String(s || ''), { width });

  if (!receipt && poCatalogueLabel(items)) {
    drawCataloguePo({
      doc,
      po,
      vendor,
      creator,
      warehouse,
      company,
      purchase,
      hidden,
      totals: t,
      ref,
      text,
      label,
      rule,
      hOf,
      fmtDate,
      logo: LOGO_RED,
      m: M,
      w: W,
      bottom: BOTTOM,
    });
    return finish();
  }

  // header
  let y = 44;
  try {
    doc.image(LOGO_RED, M, y, { height: 32 });
  } catch {
    text(brand, M, y + 6, { size: 16, bold: true, color: RED });
  }
  text(title, A4.w - M - 240, y - 2, {
    size: 19,
    bold: true,
    width: 240,
    align: 'right',
  });
  let my = y + 26;
  for (const [k, v] of receipt
    ? [
        ['GRN', ref],
        ['Received', fmtDate(receipt.receivedAt)],
        ['Purchase order', po.poNumber],
      ]
    : [
        ['No.', ref],
        ['Date', fmtDate(po.orderDate || po.createdAt)],
        ['Deliver by', po.expectDeliveryDate ? fmtDate(po.expectDeliveryDate) : 'As agreed'],
      ]) {
    text(k, A4.w - M - 240, my, { size: 8, color: MUTED, width: 140, align: 'right' });
    text(v, A4.w - M - 92, my, { size: 8, bold: true, width: 92, align: 'right' });
    my += 12;
  }
  y = Math.max(my, y + 62) + 6;
  rule(y, { color: RED, w: 1 });
  y += 18;

  // vendor · deliver to
  const half = W / 2 - 10;
  label('Vendor', M, y);
  label(receipt ? 'Received at' : 'Deliver to', A4.w - M - half, y, {
    width: half,
    align: 'right',
  });
  let ly = y + 12;
  text(vendor.vendorName || '—', M, ly, { size: 12.5, bold: true, width: half });
  ly += hOf(vendor.vendorName || '—', half, 12.5, true) + 3;
  const vLines = [
    vendor.address,
    [vendor.city, vendor.state, vendor.pincode].filter(Boolean).join(', '),
    [vendor.contactPerson, vendor.phone].filter(Boolean).join(' · '),
    vendor.email,
  ].filter(Boolean);
  for (const l of vLines) {
    text(l, M, ly, { size: 8.5, width: half });
    ly += hOf(l, half) + 3;
  }
  let ry = y + 13;
  const dLines = [
    brand,
    warehouse?.name && warehouse.name !== brand ? warehouse.name : null,
    warehouse?.address || company.address,
    [company.phone, String(company.website || '').replace(/^https?:\/\/(www\.)?/i, '')]
      .filter(Boolean)
      .join(' · '),
  ].filter(Boolean);
  for (const l of dLines) {
    text(l, A4.w - M - half, ry, { size: 8.5, width: half, align: 'right' });
    ry += hOf(l, half) + 3;
  }
  y = Math.max(ly, ry) + 12;

  // references strip
  const sum = (key) => items.reduce((n, item) => n + Number(item[key] || 0), 0);
  const refs = receipt
    ? [
        ['Products', items.length],
        ['Good', String(sum('quantity'))],
        ['Damaged', String(sum('damaged'))],
      ]
    : [
        ['Your reference', po.vendorRef],
        ['Payment', po.paymentTerms || vendor.paymentTerms || purchase.paymentTerms],
        ['Delivery', po.deliveryTerms || purchase.deliveryTerms],
      ];
  const bw = W / refs.length;
  const stripH = Math.max(46, ...refs.map(([, v]) => hOf(v || '—', bw - 18, 8, true) + 28));
  doc.rect(M, y, W, stripH).fill('#f6f6f6');
  refs.forEach(([k, v], i) => {
    const x = M + i * bw;
    if (i)
      doc
        .moveTo(x, y + 8)
        .lineTo(x, y + stripH - 8)
        .lineWidth(0.5)
        .strokeColor(RULE)
        .stroke();
    label(k, x + 10, y + 9, { width: bw - 16 });
    text(v || '—', x + 10, y + 21, {
      size: 8,
      bold: Boolean(v),
      color: v ? INK : MUTED,
      width: bw - 18,
    });
  });
  y += stripH + 16;

  // items
  const cols = receipt
    ? [
        { k: 'no', l: '#', x: M, w: 22 },
        { k: 'name', l: 'Product', x: M + 22, w: 223 },
        { k: 'good', l: 'Good', x: M + 245, w: 90, a: 'right' },
        { k: 'damaged', l: 'Damaged', x: M + 335, w: 90, a: 'right' },
        { k: 'received', l: 'Total received', x: M + 425, w: W - 425, a: 'right' },
      ]
    : [
        { k: 'no', l: '#', x: M, w: 22 },
        { k: 'name', l: 'Product', x: M + 22, w: 223 },
        { k: 'qty', l: 'Qty', x: M + 245, w: 40, a: 'right' },
        { k: 'rate', l: 'Rate', x: M + 285, w: 64, a: 'right' },
        { k: 'disc', l: 'Disc.', x: M + 349, w: 42, a: 'right' },
        { k: 'amt', l: 'Amount', x: M + 427, w: W - 427, a: 'right' },
      ];
  const keys = { no: 'sno', rate: 'price', disc: 'discount', amt: 'total' };
  const visible = cols.filter((c) =>
    c.k === 'name'
      ? !(hidden.has('name') && hidden.has('code') && hidden.has('hsn'))
      : !hidden.has(keys[c.k] || c.k),
  );
  // Keep the original positions, widths and combined product/code/HSN cell.
  const head = () => {
    for (const c of visible)
      label(
        c.k === 'name' && hidden.has('name') ? 'Code / HSN' : c.l,
        c.x + (c.a === 'right' ? 0 : 3),
        y + 8,
        { width: c.w - 3, align: c.a || 'left' },
      );
    y += 22;
    rule(y);
  };
  if (visible.length) head();
  if (visible.length)
    t.lines.forEach((l, i) => {
      const sub = [
        !hidden.has('code') && (l.companyCode || l.productCode),
        !hidden.has('hsn') && l.hsn ? `HSN ${l.hsn}` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      const nh = hidden.has('name') ? 0 : hOf(l.productName || 'Item', 215);
      const h = Math.max(28, nh + (sub ? 11 : 0) + 14);
      if (y + h > BOTTOM - 40) {
        doc.addPage();
        y = 44;
        label(`${title} ${ref} (contd.)`, M, y);
        y += 12;
        head();
      }
      const mid = y + h / 2;
      const block = nh + (sub ? 11 : 0);
      if (!hidden.has('sno'))
        text(String(i + 1), M + 3, mid - 5, { size: 8.5, color: MUTED, lineBreak: false });
      if (!hidden.has('name'))
        text(l.productName || 'Item', M + 25, mid - block / 2, { size: 8.5, width: 215 });
      if (sub)
        text(sub, M + 25, mid - block / 2 + nh + 1, {
          size: 7,
          color: MUTED,
          width: 215,
          lineBreak: false,
          ellipsis: true,
        });
      const d = Number(l.discountInput) || 0;
      const disc = d
        ? String(l.discountType || 'percent') === 'percent'
          ? `${d % 1 ? d.toFixed(1) : d}%`
          : `−${whole(d)}`
        : '—';
      const vals = receipt
        ? {
            good: Number(l.quantity),
            damaged: Number(l.damaged),
            received: Number(l.quantity) + Number(l.damaged),
          }
        : {
            qty: Number(l.qty).toLocaleString('en-IN'),
            rate: money(l.rate),
            disc,
            amt: money(l.net),
          };
      for (const c of visible.filter((c) => c.k !== 'no' && c.k !== 'name')) {
        text(vals[c.k], c.x, mid - 5, {
          size: 8.5,
          width: c.w - 3,
          align: 'right',
          lineBreak: false,
          bold: c.k === 'amt',
          color: c.k === 'disc' ? MUTED : INK,
        });
      }
      y += h;
      rule(y, { color: '#ececec' });
    });
  y += 14;

  // Notes (left) and totals (right)
  if (y + 170 > BOTTOM) {
    doc.addPage();
    y = 44;
  }
  const top = y;
  const gx = M;
  const gw = W / 2 - 24;
  // Notes sit beside the totals.
  if (po.notes) {
    y += 16;
    label('Notes', gx, y, { color: RED, size: 7 });
    y += 13;
    text(po.notes, gx, y, { size: 8, width: gw });
    y += hOf(po.notes, gw, 8);
  }
  const leftEnd = y;

  if (!receipt && !hidden.has('total')) {
    y = top;
    const bx = A4.w - M - 230;
    const lines = [
      [hidden.has('discount') ? 'Goods value' : 'Value before discount', money(t.subTotal)],
      ...(!hidden.has('discount')
        ? [['Discount', t.discount ? `−${money(t.discount)}` : money(0), t.discount ? RED : null]]
        : []),
      ['Freight', money(t.freight)],
      ['Round off', `${t.roundOff < 0 ? '−' : '+'}${money(Math.abs(t.roundOff))}`, MUTED],
    ];
    for (const [k, v, color, bold] of lines) {
      text(k, bx + 6, y, {
        size: 8.5,
        bold,
        color: color === RED ? RED : color || INK,
        width: 130,
        lineBreak: false,
      });
      text(v, bx + 130, y, {
        size: 8.5,
        bold,
        color: color || INK,
        width: 94,
        align: 'right',
        lineBreak: false,
      });
      y += 15;
    }
    doc.roundedRect(bx, y + 2, 230, 34, 4).fill(RED);
    label('PO total', bx + 12, y + 16, { color: '#ffffff', size: 8 });
    text(whole(t.grandTotal), bx + 80, y + 9, {
      size: 16,
      bold: true,
      color: '#ffffff',
      width: 140,
      align: 'right',
      lineBreak: false,
    });
    y += 42;
    const words = amountInWords(t.grandTotal);
    text(words, bx - 60, y, { size: 7.5, color: MUTED, width: 286, align: 'right' });
    y = Math.max(leftEnd, y + hOf(words, 286, 7.5)) + 12;
  }

  // terms
  const terms = (purchase.terms || []).filter(Boolean);
  if (terms.length) {
    const h = terms.reduce((a2, x) => a2 + hOf(x, W - 16, 7.5) + 3, 16);
    if (y + h > BOTTOM - 40) {
      doc.addPage();
      y = 44;
    }
    label('Terms of this purchase order', M, y, { color: RED, size: 7 });
    y += 13;
    terms.forEach((x, i) => {
      text(`${i + 1}.`, M, y, { size: 7.5, color: MUTED, width: 14, lineBreak: false });
      text(x, M + 16, y, { size: 7.5, width: W - 16, color: '#444' });
      y += hOf(x, W - 16, 7.5) + 3;
    });
    y += 6;
  }

  // signatures
  if (y + 30 > BOTTOM - 8) {
    doc.addPage();
    y = 44;
  }
  const sy = Math.max(y + 30, BOTTOM - 26);
  const sw = (W - 32) / 3;
  [
    [receipt ? 'Received by' : 'Prepared by', creator ? creator.name || creator.username : null],
    ['Approved by', null],
    [`For ${brand}`, 'Authorised signatory'],
  ].forEach(([k, v], i) => {
    const x = M + i * (sw + 16);
    doc
      .moveTo(x, sy)
      .lineTo(x + sw, sy)
      .lineWidth(0.7)
      .strokeColor('#9a9a9a')
      .stroke();
    label(k, x, sy + 6, { width: sw });
    if (v)
      text(v, x, sy - 14, { size: 8.5, width: sw, lineBreak: false, color: i === 2 ? MUTED : INK });
  });

  // footer
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    text([brand, `${title} ${ref}`, vendor.vendorName].filter(Boolean).join(' · '), M, A4.h - 30, {
      size: 6.5,
      width: 380,
      lineBreak: false,
      ellipsis: true,
    });
    text(`${i - range.start + 1} / ${range.count}`, A4.w - M - 60, A4.h - 30, {
      size: 6.5,
      width: 60,
      align: 'right',
      lineBreak: false,
    });
  }
  return finish();
}

module.exports = { buildPoPdf, buildGrnPdf, renderPoPdf };

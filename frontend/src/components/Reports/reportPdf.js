import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const ink = '#242427';
const muted = '#65656b';
const red = '#e31e24';
const rule = '#e4e4e6';
const number = (value) => Number(value).toLocaleString('en-IN');
const amount = (value) =>
  Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clean = (value) =>
  String(value ?? '—')
    .replaceAll('₹', 'INR ')
    .replace(/\s+/g, ' ')
    .trim() || '—';
const numeric = new Set(['Amount', 'Quantity', 'Stock', 'Selling Price', 'S.No']);
const summaryLabels = {
  orders: 'Orders',
  orderValue: 'Order value (INR)',
  quotationValue: 'Quoted (INR)',
  value: 'Value (INR)',
  products: 'Products',
  missingPrice: 'Without selling price',
};

export function renderReport({
  title,
  period,
  rows,
  columns,
  metrics = [],
  logo,
  now = new Date(),
}) {
  const wide = columns.length > 7 || columns.reduce((sum, c) => sum + c.title.length, 0) > 84;
  const doc = new jsPDF({
    orientation: wide ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });
  doc.setProperties({ title });
  const { width, height } = doc.internal.pageSize;
  const margin = 40,
    right = width - margin,
    span = right - margin;
  const generated = now.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  function text(value, x, y, size = 9, bold = false, color = ink, align = 'left', limit = span) {
    const str = clean(value);
    doc
      .setFont('helvetica', bold ? 'bold' : 'normal')
      .setFontSize(size)
      .setTextColor(color);
    const length = doc.getTextWidth(str);
    if (length > limit) doc.setFontSize((size * limit) / length);
    doc.text(str, x, y, { align });
  }
  const stats = [['Records', number(rows.length)], ...metrics];
  const across = Math.min(wide ? 5 : 4, stats.length);
  const summaryHeight = 46 * Math.ceil(stats.length / across);
  doc.setFillColor('#f5f3f1').rect(margin, 112, span, summaryHeight, 'F');
  stats.forEach(([name, value], i) => {
    const w = span / across,
      x = margin + 12 + (i % across) * w,
      y = 112 + Math.floor(i / across) * 46;
    text(name.toUpperCase(), x, y + 15, 7, true, muted, 'left', w - 20);
    text(value, x, y + 34, 14, true, i === 1 ? red : ink, 'left', w - 20);
  });
  const columnStyles = {};
  columns.forEach((c, i) => {
    if (c.title === 'Date' || c.title === 'Updated') columnStyles[i] = { cellWidth: 64 };
    if (c.title === 'Amount (INR)') columnStyles[i] = { minCellWidth: 77 };
  });
  autoTable(doc, {
    startY: 126 + summaryHeight,
    margin: { top: 111, bottom: 53, left: margin, right: margin },
    theme: 'plain',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    head: [columns.map((c) => clean(c.title).toUpperCase())],
    body: rows.map((row) => columns.map((c) => clean(row[c.key]))),
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 8, bottom: 8, left: 5, right: 5 },
      textColor: ink,
      overflow: 'linebreak',
      valign: 'middle',
      lineWidth: { bottom: 0.5 },
      lineColor: rule,
    },
    headStyles: {
      fontSize: 7.4,
      textColor: muted,
      fontStyle: 'bold',
      lineWidth: { bottom: 1 },
      lineColor: red,
    },
    columnStyles,
    didParseCell({ cell, column }) {
      if (columns[column.index].numeric) cell.styles.halign = 'right';
    },
  });
  const pages = doc.getNumberOfPages();
  const image = doc.getImageProperties(logo);
  const scale = Math.min(108 / image.width, 33 / image.height);
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.addImage(logo, 'PNG', margin, 36, image.width * scale, image.height * scale, 'brand');
    text(title, right, 51, 19, true, ink, 'right', span - 125);
    text(period || 'All time', right, 70, 9, false, muted, 'right', span - 125);
    text('COMMAND CENTER   /   REPORTS', margin, 88, 7, true, red);
    text('Generated ' + generated, right, 88, 8, false, muted, 'right');
    doc.setDrawColor(red).setLineWidth(1).line(margin, 98, right, 98);
    doc
      .setDrawColor(rule)
      .setLineWidth(0.6)
      .line(margin, height - 38, right, height - 38);
    text(title, margin, height - 23, 7.5, false, muted, 'left', span - 85);
    text(i + ' / ' + pages, right, height - 23, 8, true, ink, 'right');
  }
  return doc;
}

export async function downloadReport(options) {
  const response = await fetch(new URL('../../assets/img/report-logo-red.png', import.meta.url));
  if (!response.ok) throw new Error('Report logo unavailable');
  const doc = renderReport({ ...options, logo: new Uint8Array(await response.arrayBuffer()) });
  doc.save(options.title.replace(/[/\\:*?"<>|]/g, '-') + '.pdf');
}

export function downloadAnalytics(data, period, format) {
  const metrics = Object.entries(summaryLabels)
    .filter(
      ([key]) => data.summary?.[key] != null && (key !== 'missingPrice' || data.summary[key] > 0),
    )
    .map(([key, label]) => [
      label,
      label.includes('INR') ? amount(data.summary[key]) : number(data.summary[key]),
    ]);
  return downloadReport({
    title: data.title,
    period,
    metrics,
    columns: data.columns.map((c) => ({
      ...c,
      numeric: ['number', 'money', 'percent'].includes(c.type),
    })),
    rows: data.rows.map((row) =>
      Object.fromEntries(data.columns.map((c) => [c.key, format(row[c.key], c.type)])),
    ),
  });
}

export function generatePDF(data, title, period) {
  if (!data.length) throw new Error('No report rows');
  const keys = Object.keys(data[0]);
  const metrics = [];
  const sum = (key) => data.reduce((n, row) => n + (Number(row[key]) || 0), 0);
  if (keys.includes('Amount')) metrics.push(['Total amount (INR)', amount(sum('Amount'))]);
  const qty = keys.find((k) => k === 'Quantity' || k === 'Stock');
  if (qty)
    metrics.push(
      ['Total units', number(sum(qty))],
      ['Out of stock', number(data.filter((r) => Number(r[qty]) === 0).length)],
    );
  const columns = keys.map((key) => ({
    key,
    title: ['Amount', 'Selling Price'].includes(key) ? key + ' (INR)' : key,
    numeric: numeric.has(key),
  }));
  const rows = data.map((row) =>
    Object.fromEntries(
      keys.map((key) => {
        const v = row[key];
        if (key === 'Status') return [key, String(v || '—').replaceAll('_', ' ')];
        if (
          ['Amount', 'Selling Price'].includes(key) &&
          v != null &&
          v !== '' &&
          Number.isFinite(Number(v))
        )
          return [key, amount(v)];
        return [key, v];
      }),
    ),
  );
  return downloadReport({ title, period, metrics, columns, rows });
}

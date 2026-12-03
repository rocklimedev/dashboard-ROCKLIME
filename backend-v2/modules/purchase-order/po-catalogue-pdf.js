const { amountInWords, inr } = require('../../lib/quotationMath');
const { types, catalogueType, poCatalogueLabel } = require('./po-catalogue');

const standardTerms = [
  'Quote this purchase order number on all invoices, packing lists, challans and correspondence.',
  'Deliver to the stated address by the required date. Notify us in writing of any delays.',
  'Include the correct HSN code, GSTIN and e-way bill on the invoice where applicable.',
  'Material that differs from the specified brand, size, finish or other requirements will be rejected and returned at the supplier’s cost.',
  'Payment follows the agreed terms after the goods arrive in good condition and a correct tax invoice is received.',
];
const termsByType = {
  tiles: [
    'Supply tiles from a single shade and batch. Mixed batches will be rejected.',
    'Supply sealed boxes clearly marked with the shade, batch and calibre.',
    'Transit breakage is the supplier’s responsibility. Broken or chipped pieces will be deducted at the invoiced rate.',
    'Hold at least 2% extra from the same batch for four weeks to cover site wastage.',
  ],
  chemicals_and_adhesive: [
    'Material must have at least six months of shelf life remaining at delivery. Print the batch and manufacturing date on each bag.',
    'Deliver bags dry, sealed and undamaged. Torn, hardened or moisture-affected bags will be rejected.',
    'Supply the specified grade and type. Substitutions require written approval.',
  ],
  cp_fittings_and_sanitary: [
    'Supply CP fittings and sanitary items in the original sealed manufacturer packaging with warranty documents.',
    'Include concealed bodies, cartridges and fixing accessories unless stated otherwise.',
    'The finish must match the approved sample. Variations in finish shade will be rejected.',
  ],
};

const descriptions = ['name', 'Product description', 3.2];
const brand = ['brand', 'Brand', 1.3];
const amount = ['total', 'Amount', 1.2, 'right'];
const columns = {
  tiles: [
    ['name', 'Tile / item description', 3],
    ['size', 'Size', 1.1],
    ['seriesFinish', 'Series / finish', 1.5],
    ['shadeBatch', 'Shade / batch', 1.1],
    ['qty', 'Boxes', 0.9, 'right'],
    ['sqftPerBox', 'Sq.ft / box', 1, 'right'],
    ['area', 'Total sq.ft', 1, 'right'],
    ['price', 'Rate / sq.ft', 1.1, 'right'],
    amount,
  ],
  chemicals_and_adhesive: [
    descriptions,
    brand,
    ['gradeType', 'Grade / type', 1.4],
    ['packSize', 'Pack size', 1.1],
    ['qty', 'Bags', 0.8, 'right'],
    ['price', 'Rate / bag', 1.2, 'right'],
    amount,
  ],
  cp_fittings_and_sanitary: [
    descriptions,
    brand,
    ['code', 'Code', 1.6],
    ['qty', 'Qty', 0.8, 'right'],
    ['price', 'Rate', 1.2, 'right'],
    amount,
  ],
  '': [
    descriptions,
    ['code', 'Code', 1.6],
    ['qty', 'Qty', 0.8, 'right'],
    ['price', 'Rate', 1.2, 'right'],
    amount,
  ],
};

const number = (value, digits = 2) =>
  Number(value).toLocaleString('en-IN', { maximumFractionDigits: digits });
const money = (value) => inr(value, { symbol: false });

function tileMeasures(line) {
  const perBox = Number(line.pcsPerBox);
  const boxArea = Number(line.sqftPerBox);
  const pieceArea = Number(line.sqftPerPiece) || (perBox > 0 && boxArea > 0 ? boxArea / perBox : 0);
  return {
    qty: perBox > 0 ? number(line.qty / perBox, 3) : `${number(line.qty)} pcs`,
    sqftPerBox:
      boxArea > 0 ? number(boxArea) : perBox > 0 && pieceArea > 0 ? number(perBox * pieceArea) : '',
    area: pieceArea > 0 ? line.qty * pieceArea : null,
    price: pieceArea > 0 ? money(line.rate / pieceArea) : `${money(line.rate)}/pc`,
  };
}

function drawCataloguePo({
  doc,
  po,
  vendor,
  creator,
  warehouse,
  company,
  purchase,
  hidden,
  totals,
  ref,
  text,
  label,
  rule,
  hOf,
  fmtDate,
  logo,
  m,
  w,
  bottom,
}) {
  const right = m + w;
  const red = '#e71921';
  const ink = '#1a1a1a';
  const border = '#d5d5d5';
  const fill = (x, y, width, height, color) => doc.rect(x, y, width, height).fill(color);
  const rowFields = (fields, y, height, boxed = false) => {
    const fieldWidth = w / fields.length;
    fields.forEach(([key, value], index) => {
      const x = m + index * fieldWidth;
      if (boxed) doc.rect(x, y, fieldWidth, height).lineWidth(0.5).strokeColor(border).stroke();
      label(key, x + 6, y + 5, { size: 5.2 });
      text(value, x + 6, y + 13, {
        width: fieldWidth - 12,
        height: height - 14,
        size: 7.5,
        bold: true,
        ellipsis: true,
      });
    });
  };
  const pageHeader = () => {
    doc.image(logo, m + 2, 22, { fit: [88, 34], valign: 'center' });
    doc
      .lineWidth(0.5)
      .moveTo(m + 100, 21)
      .lineTo(m + 100, 57)
      .strokeColor(border)
      .stroke();
    text('Purchase Order', m + 109, 33, { bold: true, size: 11.5 });
    [
      ['PO NO.', ref],
      ['DATE', fmtDate(po.orderDate || po.createdAt)],
    ].forEach(([key, value], i) => {
      text(key, right - 140, 31 + i * 10, { width: 54, align: 'right', size: 5 });
      text(value, right - 80, 30 + i * 10, { width: 80, align: 'right', bold: true, size: 7 });
    });
    rule(69, { color: ink, w: 1.4 });
    rule(doc.page.height - 29, { color: border });
    text(
      [company.address, company.phone, company.website].filter(Boolean).join('  ·  '),
      m,
      doc.page.height - 25,
      { size: 5.5, width: w, height: 12, ellipsis: true },
    );
  };
  const groups = new Map();
  totals.lines.forEach((line, index) => {
    const type = catalogueType(line.catalogueType);
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push({ ...line, index: index + 1 });
  });
  const tileLines = groups.get('tiles') || [];
  const areas = tileLines.map((line) => tileMeasures(line).area);
  const adhesiveLines = groups.get('chemicals_and_adhesive') || [];
  const onlyType = groups.size === 1 ? groups.keys().next().value : '';
  const brands = [...new Set(totals.lines.map((line) => line.brand).filter(Boolean))];
  const buyer = creator?.name || creator?.username;
  pageHeader();
  label('Supplier details', m, 95, { color: red, size: 6 });
  fill(m, 107, w, 32, '#f0f0f0');
  fill(m, 107, 1.5, 32, red);
  rowFields(
    [
      ['Supplier', vendor.vendorName],
      ['Contact person', vendor.contactPerson],
      ['Phone', vendor.phone],
      ['Supplier GSTIN', vendor.gstin],
    ],
    107,
    32,
  );
  rowFields(
    [
      [
        'Supplier address',
        [vendor.address, vendor.city, vendor.state, vendor.pincode].filter(Boolean).join(', '),
      ],
      [
        'Deliver to',
        [warehouse?.name, warehouse?.address || company.address].filter(Boolean).join(', '),
      ],
      ['Required by', po.expectDeliveryDate && fmtDate(po.expectDeliveryDate)],
      ['Buyer / raised by', buyer],
    ],
    157,
    36,
    true,
  );
  rowFields(
    [
      ['Category', poCatalogueLabel(totals.lines)],
      [
        onlyType === 'tiles' ? 'Brand(s)' : 'Payment terms',
        onlyType === 'tiles'
          ? brands.join(', ')
          : po.paymentTerms || vendor.paymentTerms || purchase.paymentTerms,
      ],
      onlyType === 'tiles'
        ? [
            'Total sq.ft',
            !hidden.has('qty') && areas.every((value) => value != null)
              ? number(areas.reduce((sum, value) => sum + value, 0))
              : '',
          ]
        : onlyType === 'chemicals_and_adhesive'
          ? [
              'Total bags',
              (!hidden.has('qty') &&
                number(adhesiveLines.reduce((sum, line) => sum + line.qty, 0))) ||
                '',
            ]
          : ['Delivery terms', po.deliveryTerms || purchase.deliveryTerms],
      ['Reference quotation', po.vendorRef],
    ],
    193,
    30,
    true,
  );

  let y = 231;
  for (const [type, lines] of groups) {
    const hasCodeColumn = columns[type].some(([key]) => key === 'code');
    const showItemIdentifiers = (!hasCodeColumn && !hidden.has('code')) || !hidden.has('hsn');
    const fields = [['sno', '#', 0.52], ...columns[type]].filter(
      ([key]) =>
        (key === 'name' ? !hidden.has('name') || showItemIdentifiers : !hidden.has(key)) &&
        !(hidden.has('qty') && key === 'area'),
    );
    if (!fields.length) continue;
    const weight = fields.reduce((sum, [, , width]) => sum + width, 0);
    const drawRow = (values, top, height, heading = false) => {
      let x = m;
      fields.forEach(([key, title, part, align]) => {
        const width = (part / weight) * w;
        const headingText = key === 'name' && hidden.has('name') ? 'Item identifiers' : title;
        text(heading ? headingText.toUpperCase() : values[key], x + 4, top + 4, {
          size: heading ? 5.35 : 7,
          width: width - 8,
          height: height - 4,
          align,
          bold: heading || key === 'total',
          color: heading ? '#fff' : ink,
          ellipsis: true,
        });
        x += width;
      });
    };
    const tableHeader = () => {
      label(groups.size === 1 ? 'Order items' : types[type] || 'Other order items', m, y, {
        color: red,
        size: 6,
      });
      fill(m, y + 11, w, 23, ink);
      drawRow({}, y + 12, 20, true);
      y += 34;
    };
    if (y + 60 > bottom) {
      doc.addPage();
      pageHeader();
      y = 84;
    }
    tableHeader();
    const count = groups.size === 1 ? Math.max(10, lines.length) : lines.length;
    for (let index = 0; index < count; index++) {
      const line = lines[index];
      const height = line ? 28 : 20;
      if (y + height > bottom) {
        doc.addPage();
        pageHeader();
        y = 84;
        tableHeader();
      }
      if (index % 2) fill(m, y, w, height, '#f5f5f5');
      if (line) {
        const code = line.companyCode || line.productCode;
        const measures = type === 'tiles' ? tileMeasures(line) : {};
        drawRow(
          {
            ...line,
            ...measures,
            sno: line.index,
            name: [
              !hidden.has('name') && line.productName,
              !hasCodeColumn && !hidden.has('code') && code,
              !hidden.has('hsn') && line.hsn && `HSN ${line.hsn}`,
            ]
              .filter(Boolean)
              .join(' · '),
            code,
            qty: measures.qty ?? number(line.qty),
            area: measures.area == null ? '' : number(measures.area),
            price: measures.price ?? money(line.rate),
            total: money(line.net),
          },
          y,
          height,
        );
      }
      y += height;
    }
    rule(y, { color: border });
    y += 15;
  }

  if (y + 167 > bottom) {
    doc.addPage();
    pageHeader();
    y = 84;
  }
  const totalsX = right - 230;
  const terms = [
    (po.paymentTerms || vendor.paymentTerms || purchase.paymentTerms) &&
      `Payment: ${po.paymentTerms || vendor.paymentTerms || purchase.paymentTerms}`,
    (po.deliveryTerms || purchase.deliveryTerms) &&
      `Delivery: ${po.deliveryTerms || purchase.deliveryTerms}`,
    po.notes,
  ]
    .filter(Boolean)
    .join('\n');
  if (!hidden.has('total')) {
    label('Amount in words', m, y + 9, { size: 5.5 });
    text(amountInWords(totals.grandTotal), m, y + 20, { width: w - 247, size: 8 });
  }
  if (terms) text(terms, m, y + 47, { width: w - 247, height: 93, ellipsis: true, size: 7 });
  if (!hidden.has('total')) {
    const figures = [
      ['Sub-total', hidden.has('discount') ? totals.goods : totals.subTotal],
      ...(!hidden.has('discount')
        ? [
            ['Discount', totals.discount],
            ['Taxable value', totals.goods],
          ]
        : []),
      ...(!hidden.has('gst') ? [['GST', 0]] : []),
      [onlyType === 'tiles' ? 'Freight / Transport' : 'Cartage / Transport', totals.freight],
      ['Round off', totals.roundOff],
    ];
    for (const [key, value] of figures) {
      text(key, totalsX, y + 4, { size: 8 });
      text(money(value), right - 100, y + 4, { width: 100, align: 'right', size: 8 });
      y += 17;
      rule(y, { x1: totalsX });
    }
    fill(totalsX, y + 12, 230, 27, red);
    label('PO total', totalsX + 6, y + 22, { color: '#fff', size: 6 });
    text(money(totals.grandTotal), right - 139, y + 18, {
      bold: true,
      size: 11,
      color: '#fff',
      width: 133,
      align: 'right',
    });
  }

  doc.addPage();
  pageHeader();
  label('Terms & conditions', m, 85, { color: red, size: 6 });
  y = 102;
  const conditions = [
    ...new Set([
      ...standardTerms,
      ...[...groups.keys()].flatMap((type) => termsByType[type] || []),
      ...(Array.isArray(purchase.terms) ? purchase.terms.filter(Boolean) : []),
    ]),
  ];
  conditions.forEach((term, index) => {
    const height = hOf(term, w - 42, 7.5) + 12;
    if (y + height > bottom) {
      doc.addPage();
      pageHeader();
      y = 85;
    }
    text(String(index + 1).padStart(2, '0'), m, y, { bold: true, size: 7, color: red });
    text(term, m + 42, y, { width: w - 42, size: 7.5 });
    y += height;
    rule(y - 5);
  });
  if (y + 46 > bottom) {
    doc.addPage();
    pageHeader();
    y = 85;
  }
  const signY = Math.max(y + 44, bottom - 12);
  const signWidth = (w - 40) / 3;
  [
    'Prepared by',
    'Approved by',
    `For ${company.brandName || company.name || 'Chhabra Marble'}`,
  ].forEach((title, index) => {
    const x = m + index * (signWidth + 20);
    if (!index)
      text(buyer, x, signY - 12, { size: 7, width: signWidth, height: 11, ellipsis: true });
    rule(signY, { x1: x, x2: x + signWidth, color: border });
    label(title, x, signY + 6, { size: 5.5 });
  });
}

module.exports = { drawCataloguePo };

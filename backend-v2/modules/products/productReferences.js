const { Op } = require('sequelize');

function parseItems(value) {
  for (let i = 0; i < 2 && typeof value === 'string'; i++) {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
}

function makeReference(type, doc, items, productId, { includeEmpty = false } = {}) {
  const lines = parseItems(items).filter((p) => String(p?.productId) === productId);
  if (!lines.length && !includeEmpty) return null;
  const id = type === 'quotation' ? doc.quotationId : doc.id;
  const paths = {
    quotation: 'quotation',
    order: 'order',
    po: 'po',
    fgs: 'fgs',
  };
  return {
    key: `${type}:${id}`,
    type,
    id,
    number: doc.reference_number || doc.orderNo || doc.poNumber || doc.fgsNumber || id,
    date: doc.quotation_date || doc.orderDate || doc.createdAt,
    status: doc.status || '—',
    party: doc.customer?.name || doc.vendor?.vendorName || '—',
    href: `/${paths[type]}/${encodeURIComponent(id)}`,
    quantity: lines.length
      ? lines.reduce((sum, p) => sum + (Number(p.quantity ?? p.qty) || 0), 0)
      : null,
    lines: lines.map((p) => ({
      name: p.name || p.productName,
      quantity: Number(p.quantity ?? p.qty) || 0,
      price: p.unitPrice ?? p.price ?? p.sellingPrice ?? null,
      discount: p.discount ?? 0,
      discountType: p.discountType,
      total: p.total ?? p.lineTotal ?? null,
      tax: p.tax ?? null,
      optionType: p.optionType || null,
      locations: p.locations?.length
        ? p.locations
        : p.floorName || p.roomName
          ? [
              {
                floorName: p.floorName,
                roomName: p.roomName,
                assignedQuantity: p.quantity ?? p.qty,
              },
            ]
          : [],
    })),
  };
}

async function loadReferences(deps, productId, groups) {
  const {
    Quotation,
    Order,
    PurchaseOrder,
    FieldGuidedSheet,
    Customer,
    Vendor,
    QuotationItem,
    OrderItem,
    PoItem,
    FgsItem,
  } = deps;
  const sources = [
    {
      type: 'quotation',
      category: 'Quotation',
      model: Quotation,
      items: QuotationItem,
      itemId: 'quotationId',
      id: 'quotationId',
      snapshot: true,
    },
    {
      type: 'order',
      category: 'Order',
      model: Order,
      items: OrderItem,
      itemId: 'orderId',
      id: 'id',
      snapshot: true,
    },
    {
      type: 'po',
      category: 'PurchaseOrder',
      model: PurchaseOrder,
      items: PoItem,
      itemId: 'poId',
      id: 'id',
    },
    {
      type: 'fgs',
      category: 'FieldGuidedSheet',
      model: FieldGuidedSheet,
      items: FgsItem,
      itemId: 'fgsId',
      id: 'id',
    },
  ];
  const groupsByCategory = new Map(groups.map((group) => [group.category, group.records]));
  const results = await Promise.all(
    sources.map(async (source) => {
      const records = groupsByCategory.get(source.category);
      if (!records?.length) return [];
      const ids = records.map((record) => record.id);
      const [itemDocs, documents] = await Promise.all([
        source.items.find({ [source.itemId]: { $in: ids }, 'items.productId': productId }).lean(),
        source.model.findAll({
          where: { [source.id]: { [Op.in]: ids } },
          include: source.snapshot
            ? [{ model: Customer, as: 'customer', attributes: ['name'] }]
            : [{ model: Vendor, as: 'vendor', attributes: ['vendorName'] }],
        }),
      ]);
      const byId = new Map(itemDocs.map((d) => [String(d[source.itemId]), d.items]));
      return documents.map((record) => {
        const doc = record.toJSON();
        const snapshot = parseItems(doc.products);
        const id = String(doc[source.id]);
        const reference = makeReference(
          source.type,
          doc,
          source.snapshot && snapshot.length ? snapshot : byId.get(id),
          productId,
          { includeEmpty: true },
        );
        return [`${source.category}:${id}`, reference];
      });
    }),
  );
  const details = new Map(results.flat());
  const types = new Map(sources.map(({ category, type }) => [category, type]));
  return groups
    .flatMap(({ category, label, records }) =>
      records.map((record) => {
        const key = `${category}:${record.id}`;
        return {
          key,
          id: record.id,
          type: types.get(category) || category,
          number: record.label,
          lines: [],
          ...details.get(key),
          typeLabel: label,
        };
      }),
    )
    .sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));
}

module.exports = { parseItems, makeReference, loadReferences };

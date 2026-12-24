const { operationalReferences, readable } = require('./productReferenceSources');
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
  const lines = parseItems(items).filter(
    (p) => String(p?.productId || p?.id || p?.product_id) === productId,
  );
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
    number:
      [doc.reference_number, doc.orderNo, doc.poNumber, doc.fgsNumber]
        .map(readable)
        .find(Boolean) || '',
    date: doc.quotation_date || doc.orderDate || doc.createdAt,
    status: doc.status || '—',
    party: readable(doc.customer?.name || doc.vendor?.vendorName),
    href: `/${paths[type]}/${encodeURIComponent(id)}`,
    quantity: lines.length
      ? lines.reduce((sum, p) => sum + (Number(p.quantity ?? p.qty) || 0), 0)
      : null,
    lines: lines.map((p) => ({
      name: readable(p.name || p.productName),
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
        source.items.find({ [source.itemId]: { $in: ids } }).lean(),
        source.model.findAll({
          where: { [source.id]: { [Op.in]: ids } },
          include: source.snapshot
            ? [{ model: Customer, as: 'customer', attributes: ['name'] }]
            : [{ model: Vendor, as: 'vendor', attributes: ['vendorName'] }],
        }),
      ]);

      const byId = new Map();
      for (const item of itemDocs) {
        const id = String(item[source.itemId]);
        if (!byId.has(id)) byId.set(id, []);
        byId.get(id).push(...parseItems(item.items));
      }
      const references = [];
      const historical = new Map();
      for (const record of documents) {
        const doc = record.toJSON();
        const id = String(doc[source.id]);
        const snapshot = parseItems(doc.products);
        const current =
          makeReference(source.type, doc, snapshot, productId) ||
          makeReference(source.type, doc, byId.get(id), productId);
        if (current) references.push(current);
        else if (source.type === 'quotation') {
          const related = [...snapshot, ...(byId.get(id) || [])].some(
            (line) => line?.parentProductId === productId || line?.isOptionFor === productId,
          );
          if (related)
            references.push({
              ...makeReference(source.type, doc, [], productId, { includeEmpty: true }),
              detail: 'Parent of an option',
            });
          else historical.set(id, doc);
        }
      }
      if (historical.size && deps.QuotationVersion) {
        const versions = await deps.QuotationVersion.find({
          quotationId: { $in: [...historical.keys()] },
          $or: [
            'quotationItems.productId',
            'quotationData.products.productId',
            'quotationData.products.id',
          ].map((key) => ({ [key]: productId })),
        })
          .sort({ version: -1 })
          .lean();
        for (const version of versions) {
          const doc = historical.get(version.quotationId);
          if (!doc) continue;
          const ref =
            makeReference('quotation', doc, version.quotationItems, productId) ||
            makeReference('quotation', doc, version.quotationData?.products, productId);
          if (ref) {
            references.push({
              ...ref,
              detail: 'Previous version ' + version.version,
              date: version.updatedAt || ref.date,
            });
            historical.delete(version.quotationId);
          }
        }
      }
      return references.filter((r) => r.number);
    }),
  );
  const operational = await operationalReferences(deps, productId, groupsByCategory);
  return [...results.flat(), ...operational].sort(
    (a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0),
  );
}

module.exports = { parseItems, makeReference, loadReferences };

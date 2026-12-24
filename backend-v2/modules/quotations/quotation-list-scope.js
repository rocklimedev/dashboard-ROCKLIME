const { Op, fn, col, where } = require('sequelize');
const { quotationProducts } = require('../../lib/quotationProducts');
const { classifyQuotation, catalogueAssociation } = require('./quotation-type');

const aliases = {
  tiles: ['tiles', 'tile', 'tile quotation', 'tiles quotation'],
  sanitary: ['sanitary', 'sanitary quotation', 'sanitaryware'],
  mixed: ['mixed', 'mixed categories', 'mixed quotation'],
};
const normalized = fn('LOWER', fn('TRIM', col('quotationType')));
const untyped = { [Op.or]: [{ quotationType: null }, where(normalized, '')] };
function canonicalType(value) {
  const key = String(value ?? '')
    .trim()
    .toLowerCase();
  return Object.keys(aliases).find((type) => aliases[type].includes(key));
}

// Older quotations predate quotationType. Read in batches without modifying saved documents.
async function legacyLists({ Quotation, QuotationItem, Product }) {
  const lists = { sanitary: [], tiles: [], byId: new Map() };
  const batchSize = 250;
  let cursor;
  for (;;) {
    const docs = await Quotation.findAll({
      where: {
        ...untyped,
        ...(cursor ? { quotationId: { [Op.gt]: cursor } } : {}),
      },
      attributes: ['quotationId', 'products'],
      order: [['quotationId', 'ASC']],
      limit: batchSize,
      raw: true,
    });
    if (!docs.length) break;
    const lines = new Map(
      docs.map((q) => [q.quotationId, quotationProducts(q.products).filter(Boolean)]),
    );
    const missing = [...lines].filter(([, items]) => !items.length).map(([id]) => id);
    if (missing.length) {
      const fallback = await QuotationItem.find(
        { quotationId: { $in: missing } },
        { quotationId: 1, items: 1 },
      ).lean();
      for (const doc of fallback)
        lines.get(doc.quotationId)?.push(...(doc.items || []).filter(Boolean));
    }
    const ids = [
      ...new Set(
        [...lines.values()]
          .flat()
          .map((item) => item.productId || item.id)
          .filter(Boolean),
      ),
    ];
    const products = ids.length
      ? await Product.findAll({
          where: { productId: ids },
          attributes: ['productId'],
          include: [catalogueAssociation],
        })
      : [];
    const groups = Object.fromEntries(
      products.map((p) => [p.productId, p.brand_parentcategories?.slug]),
    );
    for (const [id, items] of lines) {
      const type = classifyQuotation(items, groups);
      if (type) lists.byId.set(id, type);
      if (type === 'mixed' || type === 'sanitary') lists.sanitary.push(id);
      if (type === 'mixed' || type === 'tiles') lists.tiles.push(id);
    }
    if (docs.length < batchSize) break;
    cursor = docs.at(-1).quotationId;
  }
  return lists;
}

function createListScope(deps) {
  // Share the legacy lookup between list, pagination and pipeline requests.
  let pending,
    expires = 0;
  return async function scope(type) {
    if (type == null || type === '') return null;
    type = typeof type === 'string' ? canonicalType(type) : null;
    if (!['tiles', 'sanitary'].includes(type))
      throw Object.assign(new Error('Choose sanitary or tiles.'), { status: 400 });
    if (!pending || Date.now() >= expires) {
      expires = Infinity;
      pending = legacyLists(deps).then(
        (result) => {
          expires = Date.now() + 60000;
          return result;
        },
        (error) => {
          expires = 0;
          throw error;
        },
      );
    }
    const lists = await pending;
    const legacyIds = lists[type];
    const types = [...aliases[type], ...aliases.mixed];
    const conditions = [where(normalized, { [Op.in]: types })];
    if (legacyIds.length)
      conditions.push({
        ...untyped,
        quotationId: { [Op.in]: legacyIds },
      });
    return {
      where: { [Op.or]: conditions },
      types,
      legacyIds,
      type,
      resolve: (row) => canonicalType(row.quotationType) || lists.byId.get(row.quotationId),
    };
  };
}
module.exports = { createListScope };

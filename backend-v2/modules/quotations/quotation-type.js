const { isOptional } = require('../../lib/quotationMath');

const labels = { tiles: 'Tile Quotation', sanitary: 'Sanitary Quotation' };
const catalogueGroups = { tiles: 'tiles', cp_fittings_and_sanitary: 'sanitary' };
const catalogueAssociation = { association: 'brand_parentcategories', attributes: ['slug'] };

function classifyQuotation(items, catalogueByProduct) {
  const mainItems = items.filter((item) => !isOptional(item));
  const types = new Set(
    (mainItems.length ? mainItems : items)
      .map((item) => catalogueGroups[catalogueByProduct[item.productId || item.id]])
      .filter((type) => Object.hasOwn(labels, type)),
  );
  return types.size > 1 ? 'mixed' : types.values().next().value || null;
}

async function resolveQuotationType(quotation, items, Product, transaction) {
  if (quotation.quotationType) return quotation.quotationType;
  const ids = [...new Set(items.map((item) => item.productId || item.id).filter(Boolean))];
  if (!ids.length) return null;
  const products = await Product.findAll({
    where: { productId: ids },
    attributes: ['productId'],
    include: [catalogueAssociation],
    transaction,
  });
  return classifyQuotation(
    items,
    Object.fromEntries(
      products.map((product) => [product.productId, product.brand_parentcategories?.slug]),
    ),
  );
}

module.exports = { labels, catalogueAssociation, classifyQuotation, resolveQuotationType };

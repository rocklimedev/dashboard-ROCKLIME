const types = {
  tiles: 'Tiles / Slabs',
  cp_fittings_and_sanitary: 'Sanitary',
  chemicals_and_adhesive: 'Adhesive / Grout / Chemicals',
};

function catalogueType(slug) {
  return Object.hasOwn(types, slug) ? slug : '';
}

async function withPoCatalogue(items, { Product, ProductMeta }) {
  const ids = [...new Set(items.map((item) => item.productId).filter(Boolean))];
  if (!ids.length) return items;
  const [products, fields] = await Promise.all([
    Product.findAll({
      where: { productId: ids },
      attributes: ['productId', 'meta'],
      include: [
        { association: 'brand_parentcategories', attributes: ['slug'] },
        { association: 'brand', attributes: ['brandName'] },
      ],
    }),
    ProductMeta.findAll({ attributes: ['id', 'slug'] }),
  ]);
  const byId = new Map(products.map((product) => [product.productId, product]));
  return items.map((item) => {
    const product = byId.get(item.productId);
    if (!product) return item;
    let values = product.meta;
    for (let depth = 0; depth < 3 && typeof values === 'string'; depth++) {
      try {
        values = JSON.parse(values);
      } catch {
        values = null;
      }
    }
    const meta = Object.fromEntries(fields.map(({ id, slug }) => [slug, values?.[id]]));
    return {
      ...item,
      catalogueType: catalogueType(product.brand_parentcategories?.slug),
      brand: product.brand?.brandName,
      hsn: meta.hsnCode || item.hsn,
      size: meta.sizeMm || meta.sizeFeet || meta.size || meta.dimension || meta.dimensions,
      seriesFinish: [...new Set([meta.series, meta.finish].filter(Boolean))].join(' / '),
      shadeBatch: [meta.shade, meta.batch || meta.batchNumber].filter(Boolean).join(' / '),
      packSize: meta.packSize || meta.packWeight || meta.weight,
      gradeType: [meta.grade, meta.type].filter(Boolean).join(' / '),
      pcsPerBox: meta.pcsPerBox || meta.piecesPerBox,
      sqftPerBox: meta.areaPerBox || meta.areaCoveredPerBox,
      sqftPerPiece: meta.areaPerPcs || meta.areaCoveredPerPcs,
    };
  });
}

function poCatalogueLabel(items) {
  const categories = new Set(items.map((item) => catalogueType(item.catalogueType)));
  if (!categories.size || (categories.size === 1 && categories.has(''))) return null;
  return categories.size > 1 ? 'Mixed categories' : types[categories.values().next().value];
}

module.exports = { withPoCatalogue, types, catalogueType, poCatalogueLabel };

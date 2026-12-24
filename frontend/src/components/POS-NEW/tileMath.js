// Only catalogue classification identifies a tile. Adhesives and tools also mention tiles.
export function isTileProduct(product, categories = []) {
  if (!product) return false;
  const id = product.brand_parentcategoriesId;
  const parent = product.brand_parentcategories;
  const category =
    parent?.slug || parent?.name ? parent : id && categories?.find((c) => c.id === id);
  if (id && !category) return false;
  const type = category?.slug || category?.name || product.productType;
  return /^tiles?$/i.test(String(type || '').trim());
}

// Tile area → boxes maths, shared by the cart calculator and its check.
export function coverageFromProduct(product) {
  const m = (product?.metaDetails || []).find(
    (x) => x.slug === 'coveragePerBox' || /^coverage/i.test(x.title || ''),
  );
  const v = Number(m?.value);
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function boxesFor(area, coverage, wastagePct = 10) {
  const a = Number(area) || 0;
  const c = Number(coverage) || 0;
  if (a <= 0 || c <= 0) return 0;
  return Math.ceil((a * (1 + (Number(wastagePct) || 0) / 100)) / c - 1e-9);
}

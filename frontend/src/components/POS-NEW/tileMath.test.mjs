import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTileProduct, boxesFor } from './tileMath.js';

const categories = [
  { id: 't', slug: 'tiles' },
  { id: 'a', slug: 'chemicals_and_adhesive' },
];

test('tiles support the calculator even without saved coverage', () => {
  assert.equal(isTileProduct({ brand_parentcategoriesId: 't' }, categories), true);
  assert.equal(isTileProduct({ brand_parentcategories: { name: 'Tiles' } }), true);
  assert.equal(isTileProduct({ productType: 'tile' }), true);
  assert.equal(boxesFor(100, 10, 10), 11);
});

test('unresolved categories, non-tiles and tile accessories hide the calculator', () => {
  assert.equal(isTileProduct(undefined), false);
  assert.equal(isTileProduct({ brand_parentcategoriesId: 't' }), false);
  assert.equal(
    isTileProduct(
      { name: 'Tile adhesive', brand_parentcategoriesId: 'a', productType: 'tiles' },
      categories,
    ),
    false,
  );
  assert.equal(
    isTileProduct({ name: 'Tile cutter', metaDetails: [{ slug: 'coveragePerBox', value: 10 }] }),
    false,
  );
});

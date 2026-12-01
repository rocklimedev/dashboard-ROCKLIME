const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize, DataTypes } = require('sequelize');
const { replaceBrandCategories } = require('../modules/brands/brand-category-membership');
const categoryIds = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
];

test('membership edits reuse the brand, replace only its links, and roll back invalid changes', async () => {
  const sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  const Brand = sequelize.define('Brand', { name: DataTypes.STRING });
  const BrandParentCategory = sequelize.define('BrandParentCategory', {
    id: { type: DataTypes.UUID, primaryKey: true },
  });
  const BrandParentCategoryBrand = sequelize.define('BrandParentCategoryBrand', {
    brandId: { type: DataTypes.INTEGER, primaryKey: true, references: { model: Brand, key: 'id' } },
    brandParentCategoryId: {
      type: DataTypes.UUID,
      primaryKey: true,
      references: { model: BrandParentCategory, key: 'id' },
    },
  });
  const models = { BrandParentCategory, BrandParentCategoryBrand };
  try {
    await sequelize.sync({ force: true });
    const brand = await Brand.create({ name: 'Existing brand' });
    const other = await Brand.create({ name: 'Other brand' });
    await BrandParentCategory.bulkCreate(categoryIds.map((id) => ({ id })));
    const save = (ids) =>
      sequelize.transaction((transaction) =>
        replaceBrandCategories(models, brand.id, ids, transaction),
      );
    await sequelize.transaction((transaction) =>
      replaceBrandCategories(models, other.id, [categoryIds[0]], transaction),
    );
    await save([...categoryIds, categoryIds[0]]);
    assert.equal(await BrandParentCategoryBrand.count({ where: { brandId: brand.id } }), 2);
    await save(undefined);
    assert.equal(await BrandParentCategoryBrand.count({ where: { brandId: brand.id } }), 2);
    await assert.rejects(save(['33333333-3333-4333-8333-333333333333']), /no longer exists/);
    await assert.rejects(save('invalid'), /valid parent categories/);
    await assert.rejects(
      sequelize.transaction(async (transaction) => {
        await brand.update({ name: 'Should roll back' }, { transaction });
        await replaceBrandCategories(
          models,
          brand.id,
          ['33333333-3333-4333-8333-333333333333'],
          transaction,
        );
      }),
      /no longer exists/,
    );
    assert.equal((await Brand.findByPk(brand.id)).name, 'Existing brand');
    assert.equal(await BrandParentCategoryBrand.count({ where: { brandId: brand.id } }), 2);
    await save([categoryIds[1]]);
    assert.equal(await BrandParentCategoryBrand.count({ where: { brandId: brand.id } }), 1);
    await save([]);
    assert.equal(await BrandParentCategoryBrand.count({ where: { brandId: brand.id } }), 0);
    assert.equal(await BrandParentCategoryBrand.count({ where: { brandId: other.id } }), 1);
    assert.equal(await Brand.count(), 2);
    assert.equal((await Brand.findByPk(brand.id)).name, 'Existing brand');
  } finally {
    await sequelize.close();
  }
});

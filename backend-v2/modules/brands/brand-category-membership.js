const { Op } = require('sequelize');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

async function replaceBrandCategories(models, brandId, categoryIds, transaction) {
  // Older callers omit the field; an explicit empty list clears memberships.
  if (categoryIds === undefined) return;
  if (
    !Array.isArray(categoryIds) ||
    categoryIds.length > 500 ||
    categoryIds.some(
      (id) =>
        typeof id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
    )
  )
    throw fail('Select valid parent categories.');
  const ids = [...new Set(categoryIds)];
  const categories = await models.BrandParentCategory.findAll({
    where: { id: { [Op.in]: ids } },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (categories.length !== ids.length)
    throw fail('A selected parent category no longer exists. Refresh and try again.', 409);
  await models.BrandParentCategoryBrand.destroy({ where: { brandId }, transaction });
  if (ids.length)
    await models.BrandParentCategoryBrand.bulkCreate(
      ids.map((brandParentCategoryId) => ({ brandId, brandParentCategoryId })),
      { transaction },
    );
}

module.exports = { replaceBrandCategories };

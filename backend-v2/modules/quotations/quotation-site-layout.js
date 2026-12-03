const { randomUUID } = require('node:crypto');

function layoutFloors(value) {
  for (let depth = 0; depth < 3 && typeof value === 'string'; depth++) {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
}

async function saveSiteLayout(quotation, transaction) {
  const sequelize = require('../../config/database');
  const { quotationId, customerId, shipTo, reference_number } = quotation;
  const floors = layoutFloors(quotation.floors);
  if (!customerId) return;
  if (!floors.length) {
    await sequelize.query('DELETE FROM site_maps WHERE quotationLayoutId = :quotationId', {
      replacements: { quotationId },
      transaction,
    });
    return;
  }
  await sequelize.query(
    `
    INSERT INTO site_maps
      (id, name, customerId, shipTo, quotationId, quotationLayoutId, totalFloors, floorDetails, items, status, createdAt, updatedAt)
    VALUES (:id, :name, :customerId, :shipTo, :quotationId, :quotationId, :total, :floors, JSON_ARRAY(), 'converted', NOW(), NOW())
    ON DUPLICATE KEY UPDATE
      name = :name, customerId = :customerId, shipTo = :shipTo,
      totalFloors = :total, floorDetails = :floors, updatedAt = NOW()
  `,
    {
      replacements: {
        id: randomUUID(),
        quotationId,
        customerId,
        shipTo: shipTo || null,
        name: reference_number || 'Quotation layout',
        total: floors.length,
        floors: JSON.stringify(floors),
      },
      transaction,
    },
  );
}

async function latestSiteLayout(customerId, shipTo) {
  const sequelize = require('../../config/database');
  const [row] = await sequelize.query(
    `
    SELECT name, floorDetails FROM site_maps
    WHERE quotationLayoutId IS NOT NULL AND customerId = :customerId AND shipTo <=> :shipTo
    ORDER BY updatedAt DESC, id DESC LIMIT 1
  `,
    {
      replacements: { customerId, shipTo: shipTo || null },
      type: sequelize.QueryTypes.SELECT,
    },
  );
  return row ? { name: row.name, floors: layoutFloors(row.floorDetails) } : null;
}

module.exports = { saveSiteLayout, latestSiteLayout, layoutFloors };

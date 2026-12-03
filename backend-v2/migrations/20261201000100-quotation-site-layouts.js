module.exports = {
  async up(queryInterface, DataTypes) {
    const quotes = await queryInterface.describeTable('quotations');
    if (!quotes.quotationType) {
      await queryInterface.addColumn('quotations', 'quotationType', {
        type: DataTypes.STRING(16),
        allowNull: true,
      });
    }
    const maps = await queryInterface.describeTable('site_maps');
    if (!maps.quotationLayoutId) {
      await queryInterface.addColumn('site_maps', 'quotationLayoutId', {
        type: DataTypes.UUID,
        allowNull: true,
      });
    }
    if (!maps.shipTo) {
      await queryInterface.addColumn('site_maps', 'shipTo', {
        type: DataTypes.UUID,
        allowNull: true,
      });
    }
    const indexes = await queryInterface.showIndex('site_maps');
    if (!indexes.some(({ name }) => name === 'uq_site_maps_quotation_layout')) {
      await queryInterface.addIndex('site_maps', ['quotationLayoutId'], {
        name: 'uq_site_maps_quotation_layout',
        unique: true,
      });
    }
    if (!indexes.some(({ name }) => name === 'ix_site_maps_customer_site')) {
      await queryInterface.addIndex('site_maps', ['customerId', 'shipTo', 'updatedAt'], {
        name: 'ix_site_maps_customer_site',
      });
    }
    await queryInterface.sequelize.query(`
      INSERT INTO site_maps
        (id, name, customerId, shipTo, quotationId, quotationLayoutId, totalFloors, floorDetails, items, status, createdAt, updatedAt)
      SELECT UUID(), COALESCE(NULLIF(q.reference_number, ''), 'Quotation layout'), q.customerId, q.shipTo,
        q.quotationId, q.quotationId, JSON_LENGTH(q.floors), q.floors, JSON_ARRAY(), 'converted', q.createdAt, q.updatedAt
      FROM quotations q
      LEFT JOIN site_maps s ON s.quotationLayoutId = q.quotationId
      WHERE s.id IS NULL AND q.customerId IS NOT NULL AND JSON_TYPE(q.floors) = 'ARRAY'
        AND JSON_LENGTH(q.floors) > 0
    `);
  },
  async down(queryInterface) {
    await queryInterface.removeIndex('site_maps', 'ix_site_maps_customer_site');
    await queryInterface.removeIndex('site_maps', 'uq_site_maps_quotation_layout');
    await queryInterface.removeColumn('site_maps', 'shipTo');
    await queryInterface.removeColumn('site_maps', 'quotationLayoutId');
    await queryInterface.removeColumn('quotations', 'quotationType');
  },
};

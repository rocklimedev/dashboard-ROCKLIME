module.exports = {
  async up(queryInterface, DataTypes) {
    for (const table of ['quotations', 'orders']) {
      await queryInterface.addColumn(table, 'dealId', { type: DataTypes.UUID, allowNull: true });
      await queryInterface.addIndex(table, ['dealId']);
    }
  },
  async down(queryInterface) {
    for (const table of ['orders', 'quotations']) {
      await queryInterface.removeIndex(table, ['dealId']);
      await queryInterface.removeColumn(table, 'dealId');
    }
  },
};

module.exports = {
  async up(queryInterface, DataTypes) {
    const table = 'delivery_challans';
    const tables = await queryInterface.showAllTables();
    if (tables.includes(table)) {
      const columns = await queryInterface.describeTable(table);
      if (!columns.createdAt) {
        await queryInterface.addColumn(table, 'createdAt', {
          type: DataTypes.DATE,
          allowNull: false,
          defaultValue: queryInterface.sequelize.literal('CURRENT_TIMESTAMP'),
        });
      }
      return;
    }
    await queryInterface.createTable(
      table,
      {
        dispatchId: {
          type: DataTypes.UUID,
          primaryKey: true,
          references: { model: 'order_dispatches', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        challanNo: { type: DataTypes.STRING(80), allowNull: false, unique: true },
        document: { type: DataTypes.JSON, allowNull: false },
        createdAt: { type: DataTypes.DATE, allowNull: false },
      },
      { charset: 'utf8mb4' },
    );
  },
  async down(queryInterface) {
    await queryInterface.dropTable('delivery_challans');
  },
};

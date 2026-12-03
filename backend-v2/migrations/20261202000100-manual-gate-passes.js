module.exports = {
  async up(queryInterface, DataTypes) {
    await queryInterface.createTable('manual_gate_passes', {
      id: { type: DataTypes.UUID, primaryKey: true },
      timeOut: { type: DataTypes.DATE, allowNull: false },
      document: { type: DataTypes.JSON, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false },
    });
    await queryInterface.addIndex('manual_gate_passes', ['timeOut', 'id']);
  },
  async down(queryInterface) {
    await queryInterface.dropTable('manual_gate_passes');
  },
};

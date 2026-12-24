module.exports = {
  async up(queryInterface, DataTypes) {
    await queryInterface.createTable('dispatch_gate_passes', {
      dispatchId: { type: DataTypes.UUID, primaryKey: true },
      document: { type: DataTypes.JSON, allowNull: true },
      timeOut: { type: DataTypes.DATE, allowNull: true },
      deletedAt: { type: DataTypes.DATE, allowNull: true },
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('dispatch_gate_passes');
  },
};

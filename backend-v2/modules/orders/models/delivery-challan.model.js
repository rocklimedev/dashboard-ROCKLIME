module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'DeliveryChallan',
    {
      dispatchId: { type: DataTypes.UUID, primaryKey: true },
      challanNo: { type: DataTypes.STRING(80), allowNull: false, unique: true },
      document: { type: DataTypes.JSON, allowNull: false },
    },
    { tableName: 'delivery_challans', updatedAt: false },
  );

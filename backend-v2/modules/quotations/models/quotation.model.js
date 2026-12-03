const { v4: uuidv4 } = require('uuid');

module.exports = (sequelize, DataTypes) => {
  const Quotation = sequelize.define(
    'Quotation',
    {
      quotationId: {
        type: DataTypes.UUID,
        primaryKey: true,
        defaultValue: () => uuidv4(),
      },
      document_title: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      quotation_date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
      },
      due_date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      followupDates: {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: null,
        comment: 'Array of follow-up date objects or timestamps',
      },
      reference_number: {
        type: DataTypes.STRING(50),
      },
      quotationType: { type: DataTypes.STRING(16), allowNull: true },

      // ────────────────────────────────────────
      //  NEW – Floor & Room structure
      // ────────────────────────────────────────
      totalFloors: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: 0,
        comment: 'Number of floors (cached / denormalized)',
      },
      floors: {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: [],
        comment:
          'Array of floors: [{floorId, floorName, sortOrder?, area?, rooms: [{roomId, roomName, sortOrder?, areas: [{id, name?, value, remark?, sortOrder?}], ...}], totalRooms?, totalProducts?}]',
      },
      products: {
        type: DataTypes.JSON,
        allowNull: false,
      },
      discountAmount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        comment: 'Legacy field – now mostly replaced by extraDiscountAmount',
      },
      roundOff: {
        type: DataTypes.DECIMAL(10, 2),
      },
      finalAmount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
      },
      signature_name: {
        type: DataTypes.STRING(255),
      },
      signature_image: {
        type: DataTypes.TEXT,
      },
      createdBy: {
        type: DataTypes.UUID,
        allowNull: true,
      },
      customerId: {
        type: DataTypes.UUID,
        allowNull: false,
      },
      shipTo: {
        type: DataTypes.UUID,
        allowNull: true,
      },
      extraDiscount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
      },
      extraDiscountType: {
        type: DataTypes.ENUM('percent', 'fixed'),
        allowNull: true,
      },
      miscellaneousChargeItems: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
      miscellaneousCharges: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
      additionalDiscount: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
      flatPrice: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
      shippingAmount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
      },
      gstInclusive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      // 'generic' = today's discounting; 'advanced' = D1/D2 with the GST basis below
      discountMode: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'generic' },
      // 'inclusive' | 'exclusive' | null (not chosen). Only read when discountMode is 'advanced'.
      gstBasis: { type: DataTypes.STRING(16), allowNull: true, defaultValue: null },
      gst: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: true,
        comment: 'GST percentage applied on total amount',
      },
      // Pipeline (see modules/quotations/pipeline.js)
      status: {
        type: DataTypes.STRING(16),
        allowNull: false,
        defaultValue: 'DRAFT',
      },
      statusChangedAt: { type: DataTypes.DATE, allowNull: true },
      sentAt: { type: DataTypes.DATE, allowNull: true },
      lostReason: { type: DataTypes.STRING(120), allowNull: true },
      lostNote: { type: DataTypes.TEXT, allowNull: true },
      nextFollowUp: { type: DataTypes.DATEONLY, allowNull: true },
    },
    {
      tableName: 'quotations',
      timestamps: true,
    },
  );

  Quotation.associate = (models) => {
    Quotation.belongsTo(models.User, {
      foreignKey: 'createdBy',
      as: 'creator',
    });
    Quotation.belongsTo(models.Customer, {
      foreignKey: 'customerId',
      as: 'customer',
    });
    Quotation.belongsTo(models.Address, {
      foreignKey: 'shipTo',
      as: 'shippingAddress',
    });
    Quotation.hasMany(models.Order, {
      foreignKey: 'quotationId',
      as: 'orders',
    });
  };

  return Quotation;
};

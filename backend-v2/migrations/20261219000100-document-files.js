module.exports = {
  async up(q, T) {
    await q.createTable('document_types', {
      code: { type: T.STRING(40), primaryKey: true },
      name: { type: T.STRING(100), allowNull: false, unique: true },
      sourceGroup: { type: T.STRING(40), allowNull: true },
    });
    await q.bulkInsert(
      'document_types',
      [
        ['quotation', 'Quotation', 'quotations'],
        ['order', 'Sales order', 'orders'],
        ['dispatch', 'Dispatch', 'dispatches'],
        ['invoice', 'Tax invoice', 'invoices'],
        ['gate_pass', 'Gate pass', 'dispatches'],
        ['delivery_challan', 'Delivery challan', 'challans'],
        ['credit_note', 'Credit note'],
        ['purchase_order', 'Purchase order'],
        ['delivery_proof', 'Delivery proof'],
        ['receiving', 'Receiving document'],
        ['payment_receipt', 'Payment receipt'],
        ['agreement', 'Agreement'],
        ['other', 'Other'],
      ].map(([code, name, sourceGroup = null]) => ({ code, name, sourceGroup })),
    );
    await q.createTable('deal_document_files', {
      id: { type: T.CHAR(36), primaryKey: true },
      dealId: {
        type: T.CHAR(36),
        allowNull: false,
        references: { model: 'crm_deals', key: 'id' },
        onDelete: 'CASCADE',
      },
      typeCode: {
        type: T.STRING(40),
        allowNull: false,
        references: { model: 'document_types', key: 'code' },
      },
      origin: { type: T.STRING(10), allowNull: false },
      sourceId: { type: T.STRING(100), allowNull: true },
      filename: { type: T.STRING(255), allowNull: false },
      storageKey: { type: T.CHAR(36), allowNull: false },
      mimeType: { type: T.STRING(100), allowNull: false },
      sizeBytes: { type: T.INTEGER, allowNull: false },
      createdBy: { type: T.STRING, allowNull: false },
      createdAt: { type: T.DATE, allowNull: false },
    });
    await q.addIndex('deal_document_files', ['dealId', 'typeCode'], { unique: true });
  },
  async down(q) {
    await q.dropTable('deal_document_files');
    await q.dropTable('document_types');
  },
};

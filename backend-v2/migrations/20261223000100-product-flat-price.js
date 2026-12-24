'use strict';

module.exports = {
  async up(q, S) {
    const columns = await q.describeTable('products');
    if (!columns.flatPrice)
      await q.addColumn('products', 'flatPrice', { type: S.DECIMAL(12, 2), allowNull: true });
  },
  async down(q) {
    await q.removeColumn('products', 'flatPrice');
  },
};

const { QueryTypes } = require('sequelize');
const { randomUUID } = require('node:crypto');

module.exports = {
  async up(queryInterface, DataTypes) {
    await queryInterface.addColumn('stock_counts', 'activeWarehouseId', {
      type: DataTypes.CHAR(36),
      allowNull: true,
    });
    await queryInterface.addColumn('stock_counts', 'scopeProductIds', {
      type: DataTypes.JSON,
      allowNull: true,
    });
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      const query = (sql, replacements = {}, type = QueryTypes.SELECT) =>
        sequelize.query(sql, { replacements, transaction, type });
      const drafts = await query(
        "SELECT id, warehouseId FROM stock_counts WHERE status = 'DRAFT' ORDER BY createdAt DESC, id DESC",
      );
      const byWarehouse = new Map();
      for (const draft of drafts) {
        const counts = byWarehouse.get(draft.warehouseId) || [];
        counts.push(draft.id);
        byWarehouse.set(draft.warehouseId, counts);
      }
      for (const [warehouseId, ids] of byWarehouse) {
        const [active, ...duplicates] = ids;
        await query(
          'UPDATE stock_counts SET activeWarehouseId = :warehouseId WHERE id = :active',
          { warehouseId, active },
          QueryTypes.UPDATE,
        );
        if (!duplicates.length) continue;
        const lines = await query(
          `SELECT id, countId, productId, systemQty, countedQty, createdAt, updatedAt
           FROM stock_count_lines WHERE countId IN (:ids) ORDER BY updatedAt DESC, createdAt DESC, id DESC`,
          { ids },
        );
        const activeByProduct = new Map(
          lines.filter((line) => line.countId === active).map((line) => [line.productId, line]),
        );
        const merged = new Set();
        for (const line of lines) {
          if (line.countedQty == null || merged.has(line.productId)) continue;
          merged.add(line.productId);
          if (line.countId === active) continue;
          const current = activeByProduct.get(line.productId);
          if (current) {
            await query(
              `UPDATE stock_count_lines SET systemQty = :systemQty, countedQty = :countedQty,
                updatedAt = :updatedAt WHERE id = :target`,
              { ...line, target: current.id },
              QueryTypes.UPDATE,
            );
          } else {
            await query(
              `INSERT INTO stock_count_lines (id, countId, productId, systemQty, countedQty, createdAt, updatedAt)
                VALUES (:id, :active, :productId, :systemQty, :countedQty, :createdAt, :updatedAt)`,
              { ...line, id: randomUUID(), active },
              QueryTypes.INSERT,
            );
          }
        }
        await query(
          "UPDATE stock_counts SET status = 'CANCELLED' WHERE id IN (:duplicates)",
          { duplicates },
          QueryTypes.UPDATE,
        );
      }
      if (drafts.length)
        await query(
          'DELETE FROM stock_count_lines WHERE countId IN (:ids) AND countedQty IS NULL',
          { ids: drafts.map(({ id }) => id) },
          QueryTypes.DELETE,
        );
    });
    await queryInterface.addIndex('stock_counts', ['activeWarehouseId'], {
      unique: true,
      name: 'uq_stock_count_active_godown',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('stock_counts', 'uq_stock_count_active_godown');
    await queryInterface.removeColumn('stock_counts', 'scopeProductIds');
    await queryInterface.removeColumn('stock_counts', 'activeWarehouseId');
  },
};

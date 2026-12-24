const { productCompanyCode } = require('../../lib/productCompanyCode');

const monthFormat = new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

function registerPeriod(month) {
  if (typeof month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) {
    throw Object.assign(new Error('Choose a month in YYYY-MM format'), { status: 400 });
  }
  const [year, index] = month.split('-').map(Number);
  const end = new Date(Date.UTC(year, index, 1) - 330 * 60 * 1000);
  const start = new Date(`${month}-01T00:00:00+05:30`);
  return { start, end, label: monthFormat.format(start) };
}

async function stockRegister(
  { month, warehouseId, search, direction, sort, page = 1, limit = 50 },
  { exportAll = false } = {},
) {
  const { sequelize, Warehouse } = require('../../models');
  const { QueryTypes } = require('sequelize');
  const period = registerPeriod(month);
  const where = ['l.createdAt >= :start', 'l.createdAt < :end', 'l.onHandChange <> 0'];
  const pageSize = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const pageNum = Math.min(
    Math.floor(Number.MAX_SAFE_INTEGER / pageSize),
    Math.max(1, parseInt(page, 10) || 1),
  );
  const replacements = {
    start: period.start,
    end: period.end,
    limit: pageSize,
    offset: (pageNum - 1) * pageSize,
  };
  if (warehouseId) {
    where.push('l.warehouseId = :warehouseId');
    replacements.warehouseId = warehouseId;
  }
  const orderRef =
    "COALESCE(o.orderNo, d.orderNo, CASE WHEN l.refType IN ('ORDER', 'DISPATCH') THEN l.refNo END)";
  const searchText = String(search || '').trim();
  if (searchText) {
    where.push(`(p.name LIKE :search OR p.product_code LIKE :search OR CAST(p.meta AS CHAR) LIKE :search
      OR l.refNo LIKE :search OR ${orderRef} LIKE :search OR c.name LIKE :search OR b.brandName LIKE :search)`);
    replacements.search = `%${searchText}%`;
  }
  const from = `FROM stock_ledger l
    LEFT JOIN products p ON p.productId = l.productId
    LEFT JOIN brands b ON b.id = p.brandId
    LEFT JOIN warehouses w ON w.id = l.warehouseId
    LEFT JOIN order_dispatches d ON l.refType = 'DISPATCH' AND d.id = l.refId
    LEFT JOIN order_credit_notes cn ON l.refType = 'CREDIT_NOTE' AND cn.id = l.refId
    LEFT JOIN orders o ON o.id = COALESCE(d.orderId, cn.orderId,
      CASE WHEN l.refType IN ('ORDER', 'DISPATCH') AND d.id IS NULL THEN l.refId END)
    LEFT JOIN quotations q ON q.quotationId = d.quotationId
    LEFT JOIN customers c ON c.customerId = COALESCE(o.createdFor, q.customerId)
    LEFT JOIN users u ON u.userId = l.userId
    WHERE ${where.join(' AND ')}`;
  const movement = direction === 'in' ? ' AND l.onHandChange > 0'
    : direction === 'out' ? ' AND l.onHandChange < 0' : '';
  const order = sort === 'newest' ? 'DESC' : 'ASC';
  const dbOptions = { replacements, type: QueryTypes.SELECT };
  const [rows, count, warehouse] = await Promise.all([
    sequelize.query(
      `SELECT l.id, l.productId, l.createdAt, l.refType, l.refNo, l.onHandChange,
        p.name AS productName, p.product_code AS productCode, p.meta, b.brandName AS brand,
        w.name AS warehouse, c.name AS client, ${orderRef} AS orderRef, o.id AS orderId,
        COALESCE(NULLIF(u.name, ''), u.username) AS handledBy
       ${from}${movement}
       ORDER BY l.createdAt ${order}, l.id ${order} ${exportAll ? '' : 'LIMIT :limit OFFSET :offset'}`,
      dbOptions,
    ),
    exportAll ? null : sequelize.query(`SELECT COUNT(*) AS total, COUNT(CASE WHEN l.onHandChange > 0 THEN 1 END) AS incoming ${from}`, dbOptions),
    warehouseId ? Warehouse.findByPk(warehouseId, { attributes: ['name', 'code'] }) : null,
  ]);
  if (warehouseId && !warehouse) {
    throw Object.assign(new Error('Godown not found'), { status: 404 });
  }
  const all = Number(count?.[0]?.total || 0);
  const incoming = Number(count?.[0]?.incoming || 0);
  const counts = { all, in: incoming, out: all - incoming };
  return {
    ...(!exportAll && { counts }),
    month: period.label,
    location: warehouse?.name || 'All godowns',
    sheetNo: `SR-${month.replace('-', '')}${warehouse?.code ? `-${warehouse.code}` : ''}`,
    data: rows.map(({ onHandChange, refNo, refType, meta, ...row }) => ({
      ...row,
      productCode: productCompanyCode({ meta }) || row.productCode,
      entryNo:
        refNo &&
        (refType === 'GRN' ||
          refType === 'COUNT' ||
          refType === 'CREDIT_NOTE' ||
          refType === 'DISPATCH')
          ? refNo
          : row.id.slice(0, 8).toUpperCase(),
      qtyOut: onHandChange < 0 ? -Number(onHandChange) : null,
      qtyIn: onHandChange > 0 ? Number(onHandChange) : null,
    })),
    pagination: {
      page: pageNum,
      limit: pageSize,
      total: exportAll ? rows.length : direction === "in" || direction === "out" ? counts[direction] : all,
    },
  };
}

module.exports = { stockRegister, registerPeriod };

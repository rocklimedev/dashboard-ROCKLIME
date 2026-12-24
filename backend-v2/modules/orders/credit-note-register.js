const { QueryTypes, Op } = require('sequelize');
const eligible = [
  'DELIVERED',
  'PARTIALLY_DISPATCHED',
  'PARTIALLY_DELIVERED',
  'RETURNED',
  'DISPATCHED',
];
async function dispatched(orderId, transaction) {
  const rows = await require('../../models').OrderDispatch.findAll({
    where: { orderId, status: { [Op.ne]: 'RETURNED' } },
    attributes: ['items'],
    transaction,
  });
  const totals = new Map();
  for (const row of rows) {
    const items = typeof row.items === 'string' ? JSON.parse(row.items) : row.items;
    for (const item of items || []) {
      const key = item.productId || item.id;
      if (key && Number(item.quantity) > 0)
        totals.set(key, (totals.get(key) || 0) + Number(item.quantity));
    }
  }
  return totals;
}
async function register(query, orders = false) {
  const db = require('../../models').sequelize;
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));
  const replacements = { limit, offset: (page - 1) * limit, eligible };
  const conditions = orders ? ['o.status IN (:eligible)'] : [];
  if (query.search?.trim()) {
    replacements.search = '%' + query.search.trim() + '%';
    conditions.push(
      `(o.orderNo LIKE :search OR c.name LIKE :search OR c.companyName LIKE :search ${orders ? '' : 'OR n.creditNoteNumber LIKE :search'})`,
    );
  }
  if (!orders && query.status) {
    conditions.push('n.status=:status');
    replacements.status = query.status;
  }
  if (query.orderId) {
    conditions.push('o.id=:orderId');
    replacements.orderId = query.orderId;
  }
  const from = `FROM ${orders ? 'orders o' : 'order_credit_notes n JOIN orders o ON o.id=n.orderId'}
 LEFT JOIN customers c ON c.customerId=o.createdFor ${conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''}`;
  const select = (sql) => db.query(sql, { replacements, type: QueryTypes.SELECT });
  const columns = orders
    ? 'o.id,o.status'
    : 'n.id,n.orderId,n.creditNoteNumber,n.creditNoteDate,n.totalAmount,n.totalQuantity,n.status,n.creditNoteLink';
  const [rows, [summary]] = await Promise.all([
    select(
      `SELECT ${columns},o.orderNo,c.name AS customerName,c.companyName ${from} ORDER BY ${orders ? 'o.createdAt DESC,o.id' : 'n.creditNoteDate DESC,n.id'} DESC LIMIT :limit OFFSET :offset`,
    ),
    select(
      `SELECT COUNT(*) AS total ${orders ? '' : ",COALESCE(SUM(CASE WHEN n.status IN ('ISSUED','RECEIVED') THEN n.totalAmount ELSE 0 END),0) AS amount"} ${from}`,
    ),
  ]);
  return { rows, ...summary };
}
function routes(controller) {
  const router = require('express').Router();
  const list = (orders) => async (req, res, next) => {
    try {
      res.json(await register(req.query, orders));
    } catch (err) {
      next(err);
    }
  };
  router.get('/', list(false));
  router.get('/sources', list(true));
  router.get('/sources/:orderId', controller.getOrderReturnableItems);
  router.get('/:creditNoteId', controller.getOrderCreditNoteById);
  return router;
}
async function invoices(orderId) {
  return require('../../models').TaxInvoice.findAll({
    where: { orderId },
    attributes: ['id', 'invoiceNo', 'status'],
  });
}
module.exports = { routes, eligible, dispatched, register, invoices };

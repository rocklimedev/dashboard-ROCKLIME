const { randomUUID } = require('node:crypto');
const Joi = require('joi');
const { QueryTypes } = require('sequelize');

const text = Joi.string().trim().max(255).allow('').default('');
const date = Joi.date().iso().allow(null).default(null);
const schema = Joi.object({
  type: Joi.string().valid('RETURNABLE', 'NON_RETURNABLE').required(),
  timeOut: Joi.date().iso().required(),
  issuedTo: text.empty('').required(),
  destination: text,
  contact: text,
  reference: text,
  expectedReturn: date,
  actualReturn: date,
  vehicleNo: text,
  driverCarrier: text,
  purpose: text,
  authorisedBy: text,
  department: text,
  receivedBy: text,
  remarks: Joi.string().trim().max(2000).allow('').default(''),
  items: Joi.array()
    .min(1)
    .max(200)
    .items(
      Joi.object({
        name: text.empty('').required(),
        code: text,
        quantity: Joi.number().positive().max(1000000000).required(),
        unit: text.empty('').required(),
        remarks: text,
      }),
    )
    .required(),
});

const createSchema = schema.keys({
  orderId: Joi.string().guid().required().label('Order'),
  dispatchId: Joi.string().guid().required().label('Dispatch'),
});

async function sourceOrders({ search = '', page = 1 } = {}) {
  const { sequelize } = require('../../models');
  const limit = 20;
  const offset = (Math.max(1, Math.min(Number.parseInt(page, 10) || 1, 1000000)) - 1) * limit;
  const term = String(search).trim().slice(0, 255);
  const rows = await sequelize.query(
    `SELECT o.id, o.orderNo, c.name AS customer, COUNT(d.id) AS dispatchCount
     FROM orders o
     INNER JOIN order_dispatches d ON d.orderId=o.id
     LEFT JOIN customers c ON c.customerId=o.createdFor
     ${term ? 'WHERE (o.orderNo LIKE :term OR c.name LIKE :term)' : ''}
     GROUP BY o.id,o.orderNo,c.name
     ORDER BY MAX(d.dispatchDate) DESC,o.id
     LIMIT :limit OFFSET :offset`,
    { replacements: { term: '%' + term + '%', limit: limit + 1, offset }, type: QueryTypes.SELECT },
  );
  return { orders: rows.slice(0, limit), hasMore: rows.length > limit };
}

const missing = () => Object.assign(new Error('Gate pass not found'), { status: 404 });

function manualPass({ id, document }) {
  const data = typeof document === 'string' ? JSON.parse(document) : document;
  const { gatePassLink } = require('./gate-pass');
  return {
    ...data,
    id,
    source: 'manual',
    gpNo: `GP-M-${id.toUpperCase()}`,
    status: data.actualReturn ? 'RETURNED' : 'ISSUED',
    totalQuantity: data.items.reduce((sum, item) => sum + item.quantity, 0),
    printLink: gatePassLink({ id, source: 'manual' }),
  };
}

async function getManualPass(id) {
  const { sequelize } = require('../../models');
  const [row] = await sequelize.query(
    'SELECT id, document FROM manual_gate_passes WHERE id = :id',
    { replacements: { id }, type: QueryTypes.SELECT },
  );
  if (!row) throw missing();
  return manualPass(row);
}

function validatePass(input, id) {
  const { error, value } = (id ? schema : createSchema).validate(input);
  if (error || !value) {
    throw Object.assign(new Error(error?.details[0].message || 'Gate pass data is required'), {
      status: 400,
    });
  }
  if (value.type !== 'RETURNABLE') {
    value.expectedReturn = null;
    value.actualReturn = null;
  }
  return value;
}

async function saveManualPass(input, id) {
  const value = validatePass(input, id);
  const { sequelize } = require('../../models');
  const row = { id: id || randomUUID(), timeOut: value.timeOut, now: new Date() };
  if (id) {
    // Preserve the original source, including for passes created before links were required.
    const existing = await getManualPass(id);
    for (const field of ['orderId', 'dispatchId', 'orderNo', 'dispatchNumber']) {
      if (existing[field] != null) value[field] = existing[field];
    }
    row.document = JSON.stringify(value);
    await sequelize.query(
      'UPDATE manual_gate_passes SET document = :document, timeOut = :timeOut, updatedAt = :now WHERE id = :id',
      { replacements: row },
    );
  } else {
    const { OrderDispatch, Order } = require('../../models');
    await sequelize.transaction(async (transaction) => {
      const dispatch = await OrderDispatch.findOne({
        where: { id: value.dispatchId, orderId: value.orderId },
        attributes: ['id', 'dispatchNumber'],
        include: [{ model: Order, as: 'order', required: true, attributes: ['id', 'orderNo'] }],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!dispatch)
        throw Object.assign(new Error('Select a dispatch belonging to the selected order.'), {
          status: 400,
        });
      value.orderNo = dispatch.order.orderNo;
      value.dispatchNumber = dispatch.dispatchNumber;
      row.document = JSON.stringify(value);
      await sequelize.query(
        'INSERT INTO manual_gate_passes (id, document, timeOut, createdAt, updatedAt) VALUES (:id, :document, :timeOut, :now, :now)',
        { replacements: row, transaction },
      );
    });
  }
  return manualPass(row);
}

module.exports = { validatePass, manualPass, getManualPass, saveManualPass, missing, sourceOrders };

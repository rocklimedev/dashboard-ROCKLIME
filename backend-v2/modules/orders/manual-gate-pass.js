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

async function saveManualPass(input, id) {
  const { error, value } = schema.validate(input);
  if (error || !value) {
    throw Object.assign(new Error(error?.details[0].message || 'Gate pass data is required'), {
      status: 400,
    });
  }
  if (value.type !== 'RETURNABLE') {
    value.expectedReturn = null;
    value.actualReturn = null;
  }
  const { sequelize } = require('../../models');
  const row = {
    id: id || randomUUID(),
    document: JSON.stringify(value),
    timeOut: value.timeOut,
    now: new Date(),
  };
  if (id) {
    await getManualPass(id);
    await sequelize.query(
      'UPDATE manual_gate_passes SET document = :document, timeOut = :timeOut, updatedAt = :now WHERE id = :id',
      { replacements: row },
    );
  } else {
    await sequelize.query(
      'INSERT INTO manual_gate_passes (id, document, timeOut, createdAt, updatedAt) VALUES (:id, :document, :timeOut, :now, :now)',
      { replacements: row },
    );
  }
  return manualPass(row);
}

module.exports = { manualPass, getManualPass, saveManualPass, missing };

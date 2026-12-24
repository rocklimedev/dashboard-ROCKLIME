const { QueryTypes } = require('sequelize');
const { missing, validatePass } = require('./manual-gate-pass');

async function readChange(id, transaction) {
  const { sequelize } = require('../../models');
  const [row] = await sequelize.query(
    'SELECT document, deletedAt FROM dispatch_gate_passes WHERE dispatchId = :id',
    { replacements: { id }, transaction, type: QueryTypes.SELECT },
  );
  if (row?.deletedAt) throw missing();
  return row?.document;
}

function applyChange(pass, document) {
  if (!document) return pass;
  const data = typeof document === 'string' ? JSON.parse(document) : document;
  return {
    ...pass,
    ...data,
    status: data.actualReturn ? 'RETURNED' : pass.status,
    totalQuantity: data.items.reduce((sum, item) => sum + item.quantity, 0),
  };
}

// Lock the source row to serialize edits and deletion even before the first override exists.
async function changeDispatchPass(id, input, deleting = false) {
  const { sequelize, OrderDispatch } = require('../../models');
  const value = deleting ? null : validatePass(input, id);
  return sequelize.transaction(async (transaction) => {
    const dispatch = await OrderDispatch.findByPk(id, {
      attributes: ['id'],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!dispatch) throw missing();
    const previous = await readChange(id, transaction);
    const replacements = {
      id,
      document: value ? JSON.stringify(value) : null,
      timeOut: value?.timeOut || null,
      deletedAt: deleting ? new Date() : null,
    };
    await sequelize.query(
      previous
        ? 'UPDATE dispatch_gate_passes SET document=:document, timeOut=:timeOut, deletedAt=:deletedAt WHERE dispatchId=:id'
        : 'INSERT INTO dispatch_gate_passes (dispatchId, document, timeOut, deletedAt) VALUES (:id, :document, :timeOut, :deletedAt)',
      { replacements, transaction },
    );
    return { id };
  });
}

async function deletePass(id) {
  if (!id.startsWith('manual-')) return changeDispatchPass(id, null, true);
  const { sequelize } = require('../../models');
  const count = await sequelize
    .getQueryInterface()
    .bulkDelete('manual_gate_passes', { id: id.slice(7) });
  if (count === 0) throw missing();
  return { id };
}

module.exports = { readChange, applyChange, changeDispatchPass, deletePass };

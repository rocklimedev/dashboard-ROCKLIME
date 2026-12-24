const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Sequelize, DataTypes } = require('sequelize');
const {
  saveManualPass,
  getManualPass,
  sourceOrders,
} = require('../modules/orders/manual-gate-pass');
const body = {
  type: 'NON_RETURNABLE',
  timeOut: '2026-12-14T11:00:00Z',
  issuedTo: 'Customer',
  items: [{ name: 'Tap', quantity: 2, unit: 'pcs' }],
};
test('new passes require both identifiers', async () => {
  for (const extra of [
    {},
    { orderId: randomUUID() },
    { dispatchId: randomUUID() },
    { dispatchId: 'bad', orderId: randomUUID() },
  ]) {
    await assert.rejects(saveManualPass({ ...body, ...extra }), { status: 400 });
  }
});
test('orders, dispatch linkage and editing a saved gate pass', async (t) => {
  const sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  const Order = sequelize.define(
    'Order',
    {
      id: { type: DataTypes.UUID, primaryKey: true },
      orderNo: DataTypes.STRING,
      createdFor: DataTypes.UUID,
    },
    { tableName: 'orders' },
  );
  const Customer = sequelize.define(
    'Customer',
    { customerId: { type: DataTypes.UUID, primaryKey: true }, name: DataTypes.STRING },
    { tableName: 'customers' },
  );
  const OrderDispatch = sequelize.define(
    'OrderDispatch',
    {
      id: { type: DataTypes.UUID, primaryKey: true },
      orderId: DataTypes.UUID,
      dispatchNumber: DataTypes.INTEGER,
      dispatchDate: DataTypes.DATE,
    },
    { tableName: 'order_dispatches' },
  );
  OrderDispatch.belongsTo(Order, { as: 'order', foreignKey: 'orderId' });
  for (const [path, exports] of [
    ['../models', { sequelize, Order, OrderDispatch }],
    ['../modules/orders/gate-pass', { gatePassLink: () => '/pdf' }],
  ]) {
    const key = require.resolve(path);
    const original = require.cache[key];
    require.cache[key] = { loaded: true, exports };
    t.after(() => {
      if (original) require.cache[key] = original;
      else delete require.cache[key];
    });
  }
  t.after(() => sequelize.close());
  await sequelize.sync();
  await require('../migrations/20261202000100-manual-gate-passes').up(
    sequelize.getQueryInterface(),
    DataTypes,
  );
  const orderId = randomUUID(),
    other = randomUUID(),
    dispatchId = randomUUID(),
    customerId = randomUUID();
  await Customer.create({ customerId, name: 'Acme' });
  await Order.bulkCreate([
    { id: orderId, orderNo: 'SO-1', createdFor: customerId },
    { id: other, orderNo: 'SO-2' },
  ]);
  await OrderDispatch.create({
    id: dispatchId,
    orderId,
    dispatchNumber: 3,
    dispatchDate: new Date(),
  });
  assert.deepEqual(
    (await sourceOrders()).orders.map((o) => o.orderNo),
    ['SO-1'],
  );
  assert.equal((await sourceOrders({ search: 'Acme' })).orders[0].dispatchCount, 1);
  assert.equal((await sourceOrders({ search: 'SO-2' })).orders.length, 0);
  await assert.rejects(saveManualPass({ ...body, orderId: other, dispatchId }), { status: 400 });
  await assert.rejects(saveManualPass({ ...body, orderId, dispatchId: randomUUID() }), {
    status: 400,
  });
  assert.equal((await sequelize.query('SELECT * FROM manual_gate_passes'))[0].length, 0);
  const pass = await saveManualPass({ ...body, orderId, dispatchId });
  assert.equal(pass.orderNo, 'SO-1');
  assert.equal(pass.dispatchNumber, 3);
  await saveManualPass({ ...body, issuedTo: 'Edited' }, pass.id);
  const updated = await getManualPass(pass.id);
  assert.equal(updated.issuedTo, 'Edited');
  assert.equal(updated.orderId, orderId);
  assert.equal(updated.dispatchId, dispatchId);

  const {
    deletePass,
    readChange,
    changeDispatchPass,
    applyChange,
  } = require('../modules/orders/gate-pass-changes');
  const migration = require('../migrations/20261215000100-dispatch-gate-passes');
  await migration.up(sequelize.getQueryInterface(), DataTypes);
  assert.equal(await readChange(dispatchId), undefined);
  await assert.rejects(changeDispatchPass(dispatchId, { ...body, orderId: other }), {
    status: 400,
  });
  await changeDispatchPass(dispatchId, body);
  await changeDispatchPass(dispatchId, { ...body, issuedTo: 'Changed' });
  const edited = applyChange({ id: dispatchId, orderId }, await readChange(dispatchId));
  assert.equal(edited.issuedTo, 'Changed');
  assert.equal(edited.totalQuantity, 2);
  assert.equal(edited.orderId, orderId);
  await deletePass(dispatchId);
  await assert.rejects(readChange(dispatchId), { status: 404 });
  await assert.rejects(changeDispatchPass(dispatchId, body), { status: 404 });
  assert.equal((await OrderDispatch.findByPk(dispatchId)).orderId, orderId);
  assert.equal((await getManualPass(pass.id)).issuedTo, 'Edited');
  await deletePass('manual-' + pass.id);
  await assert.rejects(getManualPass(pass.id), { status: 404 });
  await migration.down(sequelize.getQueryInterface());
});

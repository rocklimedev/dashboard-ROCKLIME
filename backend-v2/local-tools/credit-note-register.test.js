const test = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize, DataTypes: T } = require('sequelize');
test('credit register, order returns, generated PDF, existing file and replacement', async (t) => {
  const sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  t.after(() => sequelize.close());
  const id = { type: T.STRING, primaryKey: true };
  const Order = sequelize.define(
    'Order',
    { id, orderNo: T.STRING, status: T.STRING, products: T.JSON, createdFor: T.STRING },
    { tableName: 'orders' },
  );
  const Customer = sequelize.define(
    'Customer',
    { customerId: { type: T.STRING, primaryKey: true }, name: T.STRING, companyName: T.STRING },
    { tableName: 'customers' },
  );
  Order.belongsTo(Customer, { as: 'customer', foreignKey: 'createdFor' });
  const OrderDispatch = sequelize.define('Dispatch', {
    orderId: T.STRING,
    status: T.STRING,
    items: T.JSON,
  });
  const OrderCreditNote = require('../modules/orders/models/order_credit_note')(sequelize, T);
  const OrderCreditNoteItem = require('../modules/orders/models/order_credit_note_item')(
    sequelize,
    T,
  );
  OrderCreditNote.belongsTo(Order, { as: 'order', foreignKey: 'orderId' });
  OrderCreditNote.hasMany(OrderCreditNoteItem, { as: 'items', foreignKey: 'creditNoteId' });
  await sequelize.sync();
  await Customer.create({ customerId: 'c1', name: 'Customer One' });
  await Order.create({
    id: 'o1',
    orderNo: 'ORD-1',
    createdFor: 'c1',
    status: 'PARTIALLY_DISPATCHED',
    products: [{ productId: 'p1', name: 'Tap', price: 100, discount: 10, quantity: 6 }],
  });
  await OrderDispatch.bulkCreate([
    { orderId: 'o1', status: 'DISPATCHED', items: [{ productId: 'p1', quantity: 3 }] },
    { orderId: 'o1', status: 'RETURNED', items: [{ productId: 'p1', quantity: 2 }] },
  ]);
  const files = [],
    stock = [];
  function stub(path, exports) {
    const key = require.resolve(path);
    require.cache[key] = { exports };
    t.after(() => delete require.cache[key]);
  }
  stub('../models', {
    StockLedger: { findAll: async () => [] },
    sequelize,
    Order,
    OrderDispatch,
    Customer,
    OrderCreditNote,
    OrderCreditNoteItem,
    TaxInvoice: { findAll: async () => [{ invoiceNo: 'INV-1' }] },
    Product: { findByPk: async () => ({ product_code: 'T1' }) },
  });
  stub('../utils/activityLogger', async () => {});
  stub('../modules/orders/order-activity-logger', async () => {});
  stub('../modules/engagement/notification.controller', { sendNotification: async () => {} });
  stub('../modules/settings/settings.service', { getSetting: async () => ({ name: 'Company' }) });
  stub('../modules/stock/stock.service', {
    returnIn: async (data) => stock.push(data),
    returnOut: async (data) => stock.push(data),
  });
  stub('../middleware/upload', {
    uploadToFtp: async (buffer) => {
      files.push(buffer);
      return 'https://example.org/' + files.length + '.pdf';
    },
  });
  const controller = require('../modules/orders/order-credit-note.controller');
  const { register } = require('../modules/orders/credit-note-register');
  async function call(fn, req) {
    const res = {
      status(code) {
        this.code = code;
        return this;
      },
      json(data) {
        this.data = data;
      },
    };
    await fn({ ...req, user: { userId: 'u1' } }, res);
    return res;
  }
  assert.equal((await register({ search: 'Customer' }, true)).total, 1);
  const source = () => call(controller.getOrderReturnableItems, { params: { orderId: 'o1' } });
  assert.equal((await source()).data.items[0].remainingQuantity, 3);
  const issue = (quantity, number, file) =>
    call(controller.createOrderCreditNote, {
      params: { id: 'o1' },
      body: {
        creditNoteNumber: number,
        creditNoteDate: '2026-09-10',
        documentMode: file ? 'upload' : 'generate',
        items: [{ productId: 'p1', quantity }],
      },
      file,
    });
  const created = await issue(2, 'CN-1');
  assert.equal(created.code, 201, JSON.stringify(created.data));
  assert.equal(files[0].subarray(0, 5).toString(), '%PDF-');
  assert.equal(created.data.returnSummary.creditAmount, 180);
  assert.equal((await source()).data.items[0].remainingQuantity, 1);
  assert.equal((await issue(2, 'CN-2')).code, 400);
  const file = { originalname: 'external.pdf', buffer: Buffer.from('%PDF-sample') };
  assert.equal((await issue(1, 'CN-2', file)).code, 201);
  assert.equal(files[1], file.buffer);
  const list = await register({ status: 'ISSUED', search: 'ORD-1', limit: 1 });
  assert.equal(list.total, 2);
  assert.equal(list.amount, 270);
  assert.equal(list.rows.length, 1);
  const params = { creditNoteId: created.data.creditNote.id, orderId: 'o1' };
  const detail = await call(controller.getOrderCreditNoteById, { params });
  assert.equal(detail.data.creditNote.items.length, 1);
  assert.equal(detail.data.invoices[0].invoiceNo, 'INV-1');
  assert.equal((await call(controller.uploadCreditNoteDocument, { params, file })).code, 200);
  assert.equal(stock.length, 2);
  assert.equal((await source()).data.canReturn, false);
  assert.equal(
    (await call(controller.cancelOrderCreditNote, { params: { ...params, orderId: 'other' } }))
      .code,
    404,
  );
  assert.equal((await call(controller.cancelOrderCreditNote, { params })).code, 200);
  assert.equal(stock.length, 3);
  assert.equal(stock[2].quantity, 2);
  assert.equal((await source()).data.order.status, 'PARTIALLY_DISPATCHED');
  assert.equal((await source()).data.items[0].remainingQuantity, 2);
  assert.equal((await register({})).amount, 90);
  assert.equal((await call(controller.uploadCreditNoteDocument, { params, file })).code, 400);
});

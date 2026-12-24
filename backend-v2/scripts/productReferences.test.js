const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseItems,
  makeReference,
  loadReferences,
} = require('../modules/products/productReferences');

test('handles legacy JSON and preserves all matching product lines and locations', () => {
  const lines = [
    {
      productId: 'p',
      qty: 2,
      sellingPrice: 0,
      locations: [{ floorName: 'First', roomName: 'Bedroom', assignedQuantity: 2 }],
    },
    { productId: 'other', quantity: 100 },
    { productId: 'p', quantity: 3, unitPrice: 12 },
  ];
  const reference = makeReference(
    'quotation',
    { quotationId: 'q', reference_number: 'Q-1', customer: { name: 'Client' } },
    JSON.stringify(JSON.stringify(lines)),
    'p',
  );
  assert.equal(reference.quantity, 5);
  assert.equal(reference.lines.length, 2);
  assert.equal(reference.lines[0].price, 0);
  assert.equal(reference.lines[0].locations[0].roomName, 'Bedroom');
  assert.equal(reference.href, '/quotation/q');
  assert.deepEqual(parseItems('bad JSON'), []);
  assert.equal(makeReference('order', { id: 'o' }, lines, 'absent'), null);
});

test('only shows identifiable source documents, with item fallback for stale snapshots', async () => {
  const model = (docs) => ({ findAll: async () => docs.map((doc) => ({ toJSON: () => doc })) });
  const items = (docs) => ({ find: () => ({ lean: async () => docs }) });
  const dependencies = {
    Customer: {},
    Vendor: {},
    Quotation: model([
      {
        quotationId: 'q',
        reference_number: 'QUO-1',
        products: [{ productId: 'p', quantity: 2 }],
        quotation_date: '2026-01-01',
      },
    ]),
    Order: model([
      { id: 'stale', orderNo: 'ORD-2', products: [{ productId: 'other', quantity: 2 }] },
      { id: 'legacy', orderNo: 'ORD-1', products: null, createdAt: '2026-02-01' },
    ]),
    PurchaseOrder: model([
      { id: 'po', poNumber: 'PO-1', vendor: { vendorName: 'Vendor' }, orderDate: '2026-03-01' },
    ]),
    FieldGuidedSheet: model([{ id: 'fgs', fgsNumber: 'FGS-1', orderDate: '2026-04-01' }]),
    QuotationItem: items([{ quotationId: 'q', items: [{ productId: 'p', quantity: 2 }] }]),
    OrderItem: items([
      { orderId: 'stale', items: [{ productId: 'p', quantity: 9 }] },
      { orderId: 'legacy', items: [{ productId: 'p', quantity: 1 }] },
      { orderId: 'deleted', items: [{ productId: 'p', quantity: 3 }] },
    ]),
    PoItem: items([{ poId: 'po', items: [{ productId: 'p', quantity: 4, unitPrice: 25 }] }]),
    FgsItem: items([{ fgsId: 'fgs', items: [{ productId: 'p', quantity: 6 }] }]),
  };
  const groups = [
    ['Quotation', ['q', 'version-only']],
    ['Order', ['legacy', 'stale', 'deleted']],
    ['PurchaseOrder', ['po']],
    ['FieldGuidedSheet', ['fgs']],
    ['Cart', ['cart']],
  ].map(([category, ids]) => ({
    category,
    label: category,
    records: ids.map((id) => ({ id, label: id })),
  }));
  const references = await loadReferences(dependencies, 'p', groups);
  assert.deepEqual(
    references.map((r) => r.key),
    ['fgs:fgs', 'po:po', 'order:legacy', 'quotation:q', 'order:stale'],
  );
  assert.equal(references.find((r) => r.type === 'po').party, 'Vendor');
  assert.equal(references.find((r) => r.type === 'po').lines[0].price, 25);
  assert.equal(references.find((r) => r.id === 'stale').quantity, 9);
  assert.equal(
    references.some((r) => r.id === 'deleted'),
    false,
  );
  assert.equal(
    references.every((r) => r.href && r.number),
    true,
  );
});

test('inventory history and stock counts use their sources, preserve zero and omit missing records', async () => {
  const model = (rows) => ({ findAll: async () => rows });
  const raw = '019d575a-5107-764e-a4e1-c80d37cf76cc';
  const deps = {
    InventoryHistory: model([
      {
        id: raw,
        action: 'remove-stock',
        change: -2,
        quantityAfter: 0,
        createdAt: '2026-03-01',
        orderNo: 'ORD-2',
      },
      { id: 'h2', action: 'add-stock', change: 2, quantityAfter: 2, createdAt: '2026-02-02' },
    ]),
    Order: model([{ id: 'order2', orderNo: 'ORD-2' }]),
    StockCountLine: model([
      { id: 'a', countId: 'c', systemQty: 4, countedQty: 0 },
      { id: 'b', countId: 'gone' },
      { id: 'bad', countId: 'invalid' },
    ]),
    StockCount: model([
      { id: 'c', countNo: 'SC-08', warehouseId: 'w', createdAt: '2026-04-01', status: 'APPROVED' },
      { id: 'invalid', countNo: raw },
    ]),
    Warehouse: model([{ id: 'w', name: 'Main warehouse' }]),
  };
  const groups = ['InventoryHistory', 'StockCountLine', 'Unknown'].map((category) => ({
    category,
    records: [{ id: raw, label: raw }],
  }));
  const refs = await loadReferences(deps, 'prod', groups);
  assert.deepEqual(
    refs.map((r) => r.number),
    ['SC-08', 'Remove stock · ORD-2', 'Add stock'],
  );
  assert.equal(refs[0].href, '/inventory/counts/c');
  assert.equal(refs[0].party, 'Main warehouse');
  assert.equal(refs[0].quantity, 0);
  assert.equal(refs[0].status, 'APPROVED');
  assert.equal(refs[1].href, '/order/order2');
  assert.equal(refs[1].quantity, -2);
  assert.equal(refs[1].detail, 'Balance after change: 0');
  assert.equal(refs[2].href, '/product/prod/inventory');
});
test('historical quotation shows the latest matching version once with a live source', async () => {
  const deps = {
    Quotation: {
      findAll: async () => [
        { toJSON: () => ({ quotationId: 'q', reference_number: 'QUO-11', products: [] }) },
      ],
    },
    QuotationItem: { find: () => ({ lean: async () => [] }) },
    QuotationVersion: {
      find: () => ({
        sort: () => ({
          lean: async () =>
            [3, 2].map((version) => ({
              quotationId: 'q',
              version,
              quotationData: { products: [{ id: 'p', qty: 4 }] },
            })),
        }),
      }),
    },
  };
  const refs = await loadReferences(deps, 'p', [
    { category: 'Quotation', records: [{ id: 'q' }, { id: 'missing' }] },
  ]);
  assert.equal(refs.length, 1);
  assert.equal(refs[0].detail, 'Previous version 3');
  assert.equal(refs[0].href, '/quotation/q');
  assert.equal(refs[0].quantity, 4);
});

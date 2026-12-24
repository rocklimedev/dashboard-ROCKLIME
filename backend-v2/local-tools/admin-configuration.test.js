const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateConfiguration } = require('../modules/settings/admin-configuration');
const { documentExportFilename } = require('../lib/documentExportFilename');
const Module = require('node:module');
const load = Module._load;
let registry = [];
Module._load = function (name, parent, ...args) {
  if (parent?.filename.endsWith('app-lock.js') && name.includes('settings.service'))
    return { getSetting: async () => ({ entries: registry }) };
  return load.call(this, name, parent, ...args);
};
const { checkAppLock, lockedApp } = require('../middleware/app-lock');
Module._load = load;
test('formats select document type and date format and sanitize filenames', () => {
  const options = {
    customerName: 'Test Customer',
    documentNumber: 'SO/10',
    date: '2026-10-27T20:00:00Z',
    documentType: 'order',
    formats: { order: '{number} - {date} - {customer}', dateFormat: 'YYYY-MM-DD' },
  };
  assert.equal(documentExportFilename(options), 'SO-10 - 2026-10-28 - Test Customer.pdf');
  assert.equal(
    documentExportFilename({ ...options, formats: { dateFormat: 'DD-MMM-YYYY' } }),
    'Test Customer - SO-10 - 28-Oct-2026.pdf',
  );
});
test('invalid templates and registries are rejected', () => {
  for (const value of ['{customer}', '{number}/{date}', '{number} - {unknown}'])
    assert.throws(() => validateConfiguration('documentExports', { quotation: value }));
  assert.throws(() =>
    validateConfiguration('apps', {
      entries: [
        {
          key: 'test',
          name: 'App',
          custom: true,
          home: '//external.com',
          module: 'orders',
          lockedRoles: [],
        },
      ],
    }),
  );
});
test('role locks apply only to selected roles; administrators retain access', () => {
  const entries = [{ key: 'quotations', lockedRoles: ['SALES'] }];
  assert.equal(
    lockedApp(entries, { roles: ['SALES'] }, 'quotations', 'quotations').key,
    'quotations',
  );
  assert.equal(lockedApp(entries, { roles: ['MANAGER'] }, 'quotations', 'quotations'), undefined);
  assert.equal(lockedApp(entries, { roles: ['ADMIN', 'SALES'] }, 'quotations', 'quotations'), null);
});
test('API locks distinguish Accounts from Orders and cover purchase orders and typed carts', async () => {
  registry = [
    { key: 'accounts', module: 'orders', lockedRoles: ['SALES'] },
    { key: 'purchase', module: 'purchase_orders', lockedRoles: ['SALES'] },
  ];
  const user = { roles: ['SALES'] };
  assert.equal((await checkAppLock({ originalUrl: '/api/payments' }, user)).key, 'accounts');
  assert.equal(await checkAppLock({ originalUrl: '/api/order/123' }, user), undefined);
  assert.equal(
    (await checkAppLock({ originalUrl: '/api/purchase-orders/123' }, user)).key,
    'purchase',
  );
  assert.equal(
    (
      await checkAppLock(
        { originalUrl: '/api/carts/workspace', body: { documentType: 'purchase-order' } },
        user,
      )
    ).key,
    'purchase',
  );
  assert.equal(await checkAppLock({ originalUrl: '/api/settings' }, user), null);
});

test('Customers follow the Deals app lock while administrators retain recovery access', async () => {
  registry = [{ key: 'crm', name: 'Deals', enabled: false, lockedRoles: ['SALES'] }];
  assert.doesNotThrow(() => validateConfiguration('apps', { entries: registry }));
  assert.equal((await checkAppLock({ originalUrl: '/api/customers' }, { roles: ['SALES'] })).key, 'crm');
  assert.equal(await checkAppLock({ originalUrl: '/api/customers' }, { roles: ['ADMIN'] }), null);
  assert.equal(await checkAppLock({ originalUrl: '/api/settings' }, { roles: ['SALES'] }), null);
});

test('Command Center locks cover Accounts APIs and leave Orders independent', async () => {
  registry = [{ key: 'reports', enabled: false }];
  const user = { roles: ['SALES'] };
  for (const originalUrl of ['/api/payments', '/api/invoices/123']) {
    assert.equal((await checkAppLock({ originalUrl }, user)).key, 'reports');
    assert.equal(await checkAppLock({ originalUrl }, { roles: ['ADMIN'] }), null);
  }
  assert.equal(await checkAppLock({ originalUrl: '/api/order/123' }, user), undefined);
});

test('dispatch history, dispatch details and gate passes follow the Orders app lock', async () => {
  const user = { roles: ['SALES'] };
  const urls = [
    '/api/order/dispatch-history',
    '/api/order/dispatch/123',
    '/api/order/gate-passes?page=1',
  ];
  registry = [{ key: 'inventory', enabled: false }];
  for (const originalUrl of urls) {
    assert.equal(await checkAppLock({ originalUrl }, user), undefined);
  }
  registry = [{ key: 'orders', enabled: false }];
  for (const originalUrl of urls) {
    assert.equal((await checkAppLock({ originalUrl }, user)).key, 'orders');
  }
});

test('legacy Operations entries use the Inventory key and display name', () => {
  const { normalizeAppEntries } = require('../modules/settings/admin-configuration');
  assert.deepEqual(normalizeAppEntries([{ key: 'operations', name: 'Operations', enabled: false }]), [
    { key: 'inventory', name: 'Inventory', enabled: false },
  ]);
  assert.deepEqual(normalizeAppEntries([
    { key: 'inventory', name: 'Operations', lockedRoles: ['SALES'] },
    { key: 'workshop', name: 'Operations', custom: true },
  ]), [
    { key: 'inventory', name: 'Inventory', lockedRoles: ['SALES'] },
    { key: 'workshop', name: 'Operations', custom: true },
  ]);
  // An entry already saved under the new key takes precedence over a legacy one.
  assert.deepEqual(
    normalizeAppEntries([
      { key: 'operations', enabled: false },
      { key: 'inventory', enabled: true },
    ]),
    [{ key: 'inventory', enabled: true }],
  );
});

test('saved Reports entries display Command Center without changing locks or custom names', () => {
  const { normalizeAppEntries } = require('../modules/settings/admin-configuration');
  assert.deepEqual(
    normalizeAppEntries([{ key: 'reports', name: 'Reports', enabled: false, lockedRoles: ['SALES'] }]),
    [{ key: 'reports', name: 'Command Center', enabled: false, lockedRoles: ['SALES'] }],
  );
  assert.deepEqual(
    normalizeAppEntries([{ key: 'reports', name: 'Sales review' }]),
    [{ key: 'reports', name: 'Sales review' }],
  );
});

test('Catalogue controls stock APIs while older inventory locks remain stock-only', async () => {
  const user = { roles: ['SALES'] };
  const stockPaths = ['/api/stock/warehouses', '/api/order/123/stock'];
  registry = [{ key: 'catalogue', lockedRoles: ['SALES'] }];
  for (const originalUrl of [...stockPaths, '/api/products']) {
    assert.equal((await checkAppLock({ originalUrl }, user)).key, 'catalogue');
  }
  registry = [{ key: 'inventory', enabled: false }];
  for (const originalUrl of stockPaths) {
    assert.equal((await checkAppLock({ originalUrl }, user)).key, 'inventory');
  }
  assert.equal(await checkAppLock({ originalUrl: '/api/products' }, user), undefined);
  registry = [];
});

test('Orders lock covers purchasing, vendor quotes and the purchase cart while vendor settings stay separate', async () => {
  const user = { roles: ['STAFF'] };
  registry = [{ key: 'orders', lockedRoles: ['STAFF'] }];
  for (const originalUrl of ['/api/purchase-orders/123', '/api/fgs/456', '/api/carts/workspace']) {
    const lock = await checkAppLock({ originalUrl, body: { documentType: 'purchase-order' } }, user);
    assert.equal(lock.key, 'orders');
  }
  assert.equal(await checkAppLock({ originalUrl: '/api/vendors' }, user), undefined);
  registry = [];
});

test('page restrictions can be saved or cleared independently of app entries', () => {
  const rule = { path: '/order/:id', lockedRoles: ['SALES'] };
  for (const routeRestrictions of [[], [rule], [{ ...rule, path: '/inventory/list?tab=movements' }]]) {
    assert.doesNotThrow(() => validateConfiguration('apps', {routeRestrictions}));
  }
  for (const routeRestrictions of [[rule, rule], [{...rule, path: '//other'}], [{...rule, lockedRoles: null}]]) {
    assert.throws(() => validateConfiguration('apps', {routeRestrictions}), {status: 400});
  }
});

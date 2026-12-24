import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithOxc } from 'vite';
import { parse } from '@babel/parser';

const url = (code) => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const file = new URL('./registry.jsx', import.meta.url);
let { code } = await transformWithOxc(await readFile(file, 'utf8'), 'registry.jsx', {
  jsx: { runtime: 'automatic' },
});
for (const node of parse(code, { sourceType: 'module' }).program.body.reverse()) {
  if (node.type !== 'ImportDeclaration') continue;
  const target = node.source.value.startsWith('.') && !node.source.value.endsWith('.js')
    ? url('export default null;')
    : import.meta.resolve(node.source.value);
  code = code.slice(0, node.source.start) + JSON.stringify(target) + code.slice(node.source.end);
}
const registry = url(code);
const {
  visibleApps,
  appForPath,
  APPS,
  isDeveloperPath,
  routeRestricted,
  dashboardRules,
  dashboardRedirects,
} = await import(registry);
const permissions = await readFile(
  new URL('../router/pagePermissions.js', import.meta.url),
  'utf8',
);
const { pagePermission, appPermission } = await import(
  url(permissions.replace("'../apps/registry'", JSON.stringify(registry)))
);
const catalogue = (modules, entries = []) =>
  visibleApps((module) => modules.includes(module), ['STAFF'], { entries }).find(
    (app) => app.key === 'catalogue',
  );

test('Catalogue owns product and stock routes while developer imports stay in Operations', () => {
  assert.equal(
    APPS.some((app) => app.key === 'inventory'),
    false,
  );
  for (const path of [
    '/inventory',
    '/inventory/list',
    '/inventory/counts/abc',
    '/inventory/products',
    '/catalogue',
  ]) {
    assert.equal(appForPath(path).key, 'catalogue');
  }
  assert.equal(appForPath('/inventory/pricing').key, 'catalogue');
  assert.equal(isDeveloperPath('/inventory/pricing'), true);
  assert.deepEqual(pagePermission('/inventory/pricing'), { developerOnly: true });
  for (const role of ['STAFF', 'ADMIN', 'DEVELOPER']) {
    const owners = visibleApps(() => true, [role])
      .filter((app) => app.items.some((item) => item.to === '/inventory/pricing'))
      .map((app) => app.key);
    assert.deepEqual(owners, role === 'DEVELOPER' ? ['catalogue'] : []);
  }
  assert.equal(appForPath('/inventory/import').key, 'devops');
  assert.equal(appPermission('/inventory/counts/:id').module, 'inventory');
  assert.equal(pagePermission('/inventory/counts/:id').module, 'inventory');
  assert.equal(appPermission('/inventory/products').module, 'products');
  assert.equal(pagePermission('/inventory/products').action, 'edit');
});
test('Enter Stock opens a dedicated Catalogue page with inventory permissions', async () => {
  const path = '/inventory/stock-entry';
  assert.equal(appForPath(path).key, 'catalogue');
  assert.equal(appPermission(path).module, 'inventory');
  assert.equal(pagePermission(path).module, 'inventory');
  const routes = await readFile(new URL('../router/routes/sidebarRoutes.jsx', import.meta.url), 'utf8');
  assert.match(routes, /path: '\/inventory\/stock-entry'[^}]*element: <SingleCountPage \/>/);
});

test('Stock Register has its own inventory page in Catalogue', () => {
  const path = '/inventory/stock-register';
  const item = catalogue(['inventory']).items.find((entry) => entry.label === 'Stock Register');
  assert.equal(item.to, path);
  assert.equal(appForPath(path).key, 'catalogue');
  assert.deepEqual(appPermission(path), { module: 'inventory', action: 'view' });
  assert.deepEqual(pagePermission(path), { module: 'inventory', action: 'view' });
});

test('Godowns belongs to Admin Console and retains inventory permissions', () => {
  const path = '/settings/godowns';
  assert.equal(appForPath(path).key, 'settings');
  assert.deepEqual(pagePermission(path), { module: 'inventory', action: 'view' });
  assert.ok(!catalogue(['inventory']).items.some((item) => item.label === 'Godowns'));
});

test('Catalogue keeps product and inventory permissions independent', () => {
  const stock = catalogue(['inventory']);
  assert.equal(stock.home, '/catalogue/dashboard');
  assert.ok(stock.items.every((item) => item.module === 'inventory'));
  const products = catalogue(['products']);
  assert.equal(products.home, '/catalogue');
  assert.ok(products.items.every((item) => item.settingsKey !== 'inventory'));
  assert.ok(
    !catalogue(['inventory', 'purchase_orders']).items.some(
      (item) => item.to === '/inventory/receive',
    ),
  );
  const legacy = catalogue(
    ['products', 'inventory'],
    [{ key: 'inventory', lockedRoles: ['STAFF'] }],
  );
  assert.ok(legacy.items.every((item) => item.settingsKey !== 'inventory'));
  assert.ok(catalogue(['inventory'], [{ key: 'catalogue', enabled: false }]).locked);
});

test('Orders owns purchase pages without granting sales access or changing vendor quote permissions', () => {
  assert.ok(!APPS.some((app) => app.key === 'purchase'));
  for (const path of [
    '/purchase-manager',
    '/inventory/receive',
    '/po/123',
    '/po/123/edit',
    '/fgs/add',
    '/fgs/123',
    '/cart/purchase-order',
  ]) {
    assert.equal(appForPath(path, APPS, '', 'catalogue').key, 'orders');
    assert.equal(appPermission(path).module, 'purchase_orders');
  }
  assert.deepEqual(pagePermission('/po/:id/edit'), { module: 'purchase_orders', action: 'edit' });
  assert.deepEqual(pagePermission('/cart/purchase-order'), {
    module: 'purchase_orders',
    action: 'write',
  });
  assert.deepEqual(pagePermission('/fgs/add'), { module: 'field_guided_sheets', action: 'write' });
  const orders = (modules, entries = []) =>
    visibleApps((mod) => modules.includes(mod), ['STAFF'], { entries }).find(
      (app) => app.key === 'orders',
    );
  const purchase = orders(['purchase_orders']);
  assert.equal(purchase.home, '/purchase-manager');
  assert.deepEqual(
    purchase.items.map((item) => item.to),
    ['/purchase-manager'],
  );
  assert.ok(orders(['orders']).items.every((item) => item.settingsKey !== 'purchase'));
  assert.deepEqual(pagePermission('/inventory/receive'), { module: 'inventory', action: 'view' });
  const both = ['orders', 'purchase_orders', 'field_guided_sheets', 'inventory'];
  assert.ok(orders(both).items.some((item) => item.to === '/inventory/receive'));
  assert.equal(orders(both).home, '/orders/list');
  assert.equal(orders(both).items.filter((item) => item.settingsKey === 'purchase').length, 3);
  assert.ok(
    orders(both, [{ key: 'purchase', enabled: false }]).items.every(
      (item) => item.settingsKey !== 'purchase',
    ),
  );
  assert.ok(orders(both, [{ key: 'orders', enabled: false }]).locked);
});

test('Command Center owns printable reports and respects the reports app lock', () => {
  const path = '/reports/pdf';
  assert.equal(appForPath(path).key, 'reports');
  assert.ok(
    !APPS.find((app) => app.key === 'settings').items.some(
      (item) => item.label === 'Printable reports',
    ),
  );
  const apps = visibleApps(() => true, ['STAFF'], {
    entries: [{ key: 'reports', enabled: false }],
  });
  assert.ok(apps.find((app) => app.key === 'reports').locked);
});

test('role page blocks hide links, replace blocked app homes and match tabs with pagination', () => {
  const config = {
    entries: [],
    routeRestrictions: [
      { path: '/quotations/sanitary', lockedRoles: ['STAFF'] },
      { path: '/inventory/list?tab=movements', lockedRoles: ['STAFF'] },
    ],
  };
  const apps = visibleApps(() => true, ['STAFF'], config);
  assert.notEqual(apps.find((a) => a.key === 'quotations').home, '/quotations/sanitary');
  assert.ok(!apps.some((a) => a.items.some((i) => i.to === '/inventory/list?tab=movements')));
  assert.equal(
    routeRestricted(config, ['OTHER', 'STAFF'], '/inventory/list', '?page=2&tab=movements'),
    true,
  );
  assert.equal(routeRestricted(config, ['STAFF'], '/inventory/list', '?tab=backorders'), false);
  assert.equal(routeRestricted(config, ['ADMIN', 'STAFF'], '/quotations/sanitary'), false);
  assert.equal(routeRestricted(config, ['OTHER'], '/quotations/sanitary'), false);
});

test('Dashboard links and saved restrictions follow the new routes', () => {
  for (const [key, path] of Object.entries({
    quotations: '/quotations',
    orders: '/orders',
    catalogue: '/catalogue/dashboard',
    settings: '/console',
  })) {
    const old = '/analytics/' + key;
    assert.equal(dashboardRedirects[old], path);
    assert.equal(appForPath(path).key, key);
    assert.equal(appForPath(path).items.find((i) => i.dashboard).to, path);
    assert.ok(
      routeRestricted(
        { routeRestrictions: [{ path: old, lockedRoles: ['STAFF'] }] },
        ['STAFF'],
        path,
      ),
    );
  }
  assert.equal(dashboardRedirects['/inventory'], '/catalogue/dashboard');
  assert.ok(!appForPath('/catalogue/dashboard').items.some((item) => item.to === '/inventory'));
  assert.deepEqual(
    dashboardRules([
      { path: '/inventory', lockedRoles: ['A'] },
      { path: '/catalogue/dashboard', lockedRoles: ['B'] },
    ]),
    [{ path: '/catalogue/dashboard', lockedRoles: ['A', 'B'] }],
  );
  assert.equal(catalogue(['inventory'], [{ key: 'inventory', enabled: false }]), undefined);
});

test('Document types is an admin-only settings page', () => {
  const path = '/settings/document-types';
  assert.equal(appForPath(path).key, 'settings');
  assert.deepEqual(pagePermission(path), { adminOnly: true });
  assert.ok(APPS.find((app) => app.key === 'settings').items.some((item) => item.to === path));
});

test('Credit notes follow Gate passes and use order permissions', () => {
  const items = APPS.find((app) => app.key === 'orders').items;
  const path = '/orders/credit-notes';
  assert.equal(items[items.findIndex((item) => item.to === '/orders/gate-passes') + 1].to, path);
  assert.equal(appForPath(path + '/123').key, 'orders');
  assert.deepEqual(pagePermission(path + '/123'), { module: 'orders', action: 'view' });
  assert.deepEqual(pagePermission(path + '/new'), { module: 'orders', action: 'write' });
});

test('Selector links and restrictions follow catalogue routes', () => {
  for (const suffix of ['', '/:bpcId']) {
    const path = '/catalogue' + suffix;
    const old = '/category-selector' + suffix;
    assert.equal(dashboardRedirects[old], path);
    assert.equal(pagePermission(path).module, 'products');
    assert.ok(routeRestricted({ routeRestrictions: [{ path: old, lockedRoles: ['STAFF'] }] }, ['STAFF'], path));
  }
});

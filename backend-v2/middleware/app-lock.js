const { getSetting } = require('../modules/settings/settings.service');
const { normalizeAppEntries } = require('../modules/settings/admin-configuration');
const ADMIN = ['SUPER_ADMIN', 'ADMIN', 'DEVELOPER'];
const APP_MODULES = {
  crm: 'crm',
  quotations: 'quotations',
  orders: 'orders',
  inventory: 'inventory',
  purchase: 'purchase_orders',
  catalogue: 'products',
  accounts: 'orders',
  reports: 'reports',
  settings: 'settings',
};
const API_APPS = {
  customers: 'crm',
  roles: 'settings',
  permission: 'settings',
  'role-permissions': 'settings',
  activity: 'settings',
  quotation: 'quotations',
  order: 'orders',
  'purchase-orders': 'purchase',
  fgs: 'purchase',
  vendors: 'purchase',
  products: 'catalogue',
  brands: 'catalogue',
  category: 'catalogue',
  'parent-categories': 'catalogue',
  'product-meta': 'catalogue',
  'brand-parent': 'catalogue',
  keyword: 'catalogue',
  stock: 'inventory',
  operations: 'devops',
  jobs: 'devops',
  payments: 'accounts',
  invoices: 'accounts',
  reports: 'reports',
  dashboard: 'reports',
  crm: 'crm',
  catalogues: 'catalogue',
};
function lockedApp(entries, user, module, appKey) {
  if ((user.roles || []).some((r) => ADMIN.includes(r))) return null;
  return entries.find(
    (app) =>
      (app.custom
        ? app.module === module
        : appKey
          ? app.key === appKey
          : APP_MODULES[app.key] === module) &&
      (app.enabled === false || app.lockedRoles?.some((r) => (user.roles || []).includes(r))),
  );
}
async function checkAppLock(req, user) {
  const segment = /^\/api\/([^/?]+)/.exec(req.originalUrl || '')?.[1];
  let appKey = API_APPS[segment];
  if (segment === 'carts') {
    const type = req.body?.documentType || req.query?.documentType;
    appKey =
      type === 'order'
        ? 'orders'
        : type === 'purchase-order'
          ? 'purchase'
          : type === 'quotation'
            ? 'quotations'
            : null;
  }
  const pathname = req.originalUrl?.split('?')[0];
  if (segment === 'order' && /\/stock(?:\/|$)/.test(pathname)) appKey = 'inventory';
  if (!appKey || (user.roles || []).some((r) => ADMIN.includes(r))) return null;
  const { entries } = await getSetting('apps');
  const apps = normalizeAppEntries(entries || []);
  // Vendor administration remains in Settings, outside the Orders workspace.
  const parent = segment === 'vendors' ? null :
    { accounts: 'reports', inventory: 'catalogue', purchase: 'orders' }[appKey];
  return lockedApp(apps, user, APP_MODULES[appKey], appKey) ||
    (parent ? lockedApp(apps, user, APP_MODULES[parent], parent) : undefined);
}
module.exports = { checkAppLock, lockedApp, APP_MODULES };

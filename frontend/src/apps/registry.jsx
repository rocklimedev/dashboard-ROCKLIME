import crmIcon from '../assets/icons/crm@1024.png';
import quotationsIcon from '../assets/icons/quotations@1024.png';
import ordersIcon from '../assets/icons/orders@1024.png';
import catalogueIcon from '../assets/icons/catalogue@1024.png';
import reportsIcon from '../assets/icons/reports@1024.png';
import adminIcon from '../assets/icons/admin@1024.png';
import './AppIcon.css';
import {
  AccountBookOutlined,
  AppstoreOutlined,
  BankOutlined,
  BarChartOutlined,
  BellOutlined,
  BookOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  ClusterOutlined,
  ContactsOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  DollarOutlined,
  ExportOutlined,
  FileAddOutlined,
  FileProtectOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  FormOutlined,
  FundProjectionScreenOutlined,
  HistoryOutlined,
  HomeOutlined,
  HourglassOutlined,
  IdcardOutlined,
  InboxOutlined,
  PayCircleOutlined,
  PhoneOutlined,
  PrinterOutlined,
  ProfileOutlined,
  ReconciliationOutlined,
  SafetyCertificateOutlined,
  ScanOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  SolutionOutlined,
  SwapOutlined,
  TagsOutlined,
  TruckOutlined,
  UserOutlined,
} from '../components/Common/AppIcons.js';

export const DEVELOPER_ROLE = 'DEVELOPER';
export const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'DEVELOPER'];

const DISPATCH_PATHS = [
  '/orders/gate-passes',
  '/orders/credit-notes',
  '/orders/delivery-challans',
  '/orders/dispatch',
  '/dispatch/',
  '/disptach',
];

export const dashboardPaths = {
  quotations: '/quotations',
  orders: '/orders',
  catalogue: '/catalogue/dashboard',
  settings: '/console',
};

export const dashboardRedirects = {
  '/category-selector': '/catalogue',
  '/category-selector/:bpcId': '/catalogue/:bpcId',
  ...Object.fromEntries(
    Object.entries(dashboardPaths).map(([key, path]) => ['/analytics/' + key, path]),
  ),
  '/inventory': dashboardPaths.catalogue,
};

// Preserve restrictions from bookmarks and merge overlapping role lists on save.
export function dashboardRules(rules = []) {
  const grouped = new Map();
  for (const { path, lockedRoles } of rules) {
    const target = dashboardRedirects[path] || path;
    const roles = grouped.get(target) || new Set();
    for (const role of lockedRoles) roles.add(role);
    grouped.set(target, roles);
  }
  return Array.from(grouped, ([path, roles]) => ({ path, lockedRoles: [...roles] }));
}

const inventoryItems = [
  { section: 'Inventory', label: 'Live stock', to: '/inventory/list', icon: <DatabaseOutlined /> },
  {
    label: 'Counts',
    to: '/inventory/stock-workspace',
    activePrefix: '/inventory/counts/',
    icon: <ScanOutlined />,
  },
  { label: 'Movements', to: '/inventory/list?tab=movements', icon: <SwapOutlined /> },

  {
    label: 'Reservations',
    to: '/inventory/list?tab=backorders',
    icon: <HourglassOutlined />,
  },
  { label: 'Stock Register', to: '/inventory/stock-register', icon: <FolderOpenOutlined /> },
].map((item) => ({ module: 'inventory', settingsKey: 'inventory', ...item }));

export const APPS = [
  {
    key: 'crm',
    name: 'Deals',
    description: 'Enquiries, follow-ups and the sales pipeline, synced with Zoho Bigin',
    color: '#722ed1',
    icon: <img className="cm-app-icon-image" src={crmIcon} alt="" aria-hidden="true" />,
    module: 'crm',
    home: '/crm',
    match: ['/crm', '/customers', '/customer/', '/analytics/crm'],
    shared: ['/cart/quotation', '/quotation/', '/order/'],
    items: [
      { label: 'Pipeline', to: '/crm', icon: <FundProjectionScreenOutlined /> },
      { label: 'Follow-ups', to: '/crm/follow-ups', icon: <PhoneOutlined /> },
      { label: 'File Manager', to: '/crm/files', icon: <FolderOpenOutlined /> },

      {
        section: 'Customers',
        label: 'Customers',
        to: '/customers/list',
        module: 'customers',
        icon: <ContactsOutlined />,
      },
    ],
  },
  {
    key: 'quotations',
    name: 'Quotations',
    description: 'Price, share and follow up quotations',
    color: '#d4380d',
    icon: <img className="cm-app-icon-image" src={quotationsIcon} alt="" aria-hidden="true" />,
    module: 'quotations',
    home: '/quotations/sanitary',
    match: ['/quotations', '/quotation/', '/cart/quotation', '/analytics/quotations'],
    shared: ['/customer/'],
    items: [
      {
        label: 'Dashboard',
        dashboard: true,
        to: dashboardPaths.quotations,
        icon: <DashboardOutlined />,
      },
      { label: 'Sanitary quotations', to: '/quotations/sanitary', icon: <FileTextOutlined /> },
      { label: 'Tiles quotations', to: '/quotations/tiles', icon: <AppstoreOutlined /> },
      { label: 'Follow-ups due', to: '/quotations/list?tab=FOLLOWUP', icon: <BellOutlined /> },
      {
        label: 'New quotation',
        to: '/cart/quotation',
        action: 'write',
        icon: <FileAddOutlined />,
      },
    ],
  },
  {
    key: 'orders',
    name: 'Orders',
    description: 'Sales orders, purchase orders, vendor quotes and dispatches',
    color: '#c41d7f',
    icon: <img className="cm-app-icon-image" src={ordersIcon} alt="" aria-hidden="true" />,
    module: 'orders',
    home: '/orders/list',
    match: [
      '/orders/list',
      '/orders/from-quotation',
      '/order/',
      '/cart/order',
      '/purchase-manager',
      '/po/',
      '/fgs/',
      '/cart/purchase-order',
      dashboardPaths.orders,
      ...DISPATCH_PATHS,
    ],
    shared: ['/customer/', '/quotation/'],
    items: [
      {
        label: 'Dashboard',
        dashboard: true,
        to: dashboardPaths.orders,
        icon: <DashboardOutlined />,
      },
      { label: 'Orders', to: '/orders/list', icon: <ShoppingCartOutlined /> },
      { label: 'Late orders', to: '/orders/list?tab=LATE', icon: <ClockCircleOutlined /> },
      { label: 'To dispatch', to: '/orders/list?tab=TODISPATCH', icon: <ExportOutlined /> },
      { label: 'Out for delivery', to: '/orders/list?tab=TRANSIT', icon: <TruckOutlined /> },

      {
        section: 'Purchase',
        label: 'Purchase orders',
        to: '/purchase-manager',
        activePrefix: '/po/',
        module: 'purchase_orders',
        settingsKey: 'purchase',
        icon: <ShopOutlined />,
      },

      {
        label: 'Receive goods',
        to: '/inventory/receive',
        module: 'inventory',
        settingsKey: 'purchase',
        icon: <InboxOutlined />,
      },

      {
        section: 'Dispatch',
        label: 'Gate passes',
        to: '/orders/gate-passes',
        module: 'orders',
        icon: <IdcardOutlined />,
      },
      {
        label: 'Credit notes',
        to: '/orders/credit-notes',
        module: 'orders',
        icon: <FileTextOutlined />,
      },
      {
        label: 'Delivery Challans',
        to: '/orders/delivery-challans',
        module: 'orders',
        icon: <ProfileOutlined />,
      },
      {
        label: 'Dispatch Register',
        to: '/orders/dispatch/all',
        module: 'orders',
        icon: <ReconciliationOutlined />,
      },
    ],
  },
  {
    key: 'catalogue',
    name: 'Catalogue',
    description: 'Products, pricing, inventory and brand catalogues',
    color: '#531dab',
    icon: <img className="cm-app-icon-image" src={catalogueIcon} alt="" aria-hidden="true" />,
    module: 'products',
    home: '/catalogue',
    shared: ['/order/', '/orders/list'],
    match: [
      '/catalogues',
      '/inventory',
      '/catalogue',
      '/store/',
      '/product/',
      dashboardPaths.catalogue,
    ],
    items: [
      {
        label: 'Dashboard',
        dashboard: true,
        to: dashboardPaths.catalogue,
        icon: <DashboardOutlined />,
      },
      { label: 'Products', to: '/catalogue', icon: <AppstoreOutlined /> },
      {
        label: 'Manage products',
        to: '/inventory/products',
        module: 'products',
        action: 'edit',
        icon: <FormOutlined />,
      },
      {
        label: 'Update pricing',
        to: '/inventory/pricing',
        module: 'products',
        action: 'edit',
        developerOnly: true,
        icon: <DollarOutlined />,
      },
      { label: 'Catalogues', to: '/catalogues', icon: <BookOutlined /> },

      ...inventoryItems,
    ],
  },
  {
    key: 'reports',
    name: 'Command Center',
    description: 'My day, sales, reports, and accounts',
    color: '#7cb305',
    icon: <img className="cm-app-icon-image" src={reportsIcon} alt="" aria-hidden="true" />,
    home: '/reports/list',
    match: ['/reports', '/dashboard', '/my-day', '/accounts', '/analytics/reports'],
    shared: ['/order/'],
    items: [
      { label: 'My day', to: '/my-day', icon: <CalendarOutlined /> },
      { label: 'All reports', to: '/reports/list', icon: <BarChartOutlined /> },
      { label: 'Reports', to: '/reports/pdf', icon: <PrinterOutlined /> },
      {
        section: 'Accounts',
        label: 'Money due',
        to: '/accounts',
        module: 'orders',
        action: 'edit',
        settingsKey: 'accounts',
        icon: <AccountBookOutlined />,
      },
      {
        label: 'Payments received',
        to: '/accounts?tab=payments',
        module: 'orders',
        action: 'edit',
        settingsKey: 'accounts',
        icon: <PayCircleOutlined />,
      },
      {
        label: 'Tax invoices',
        to: '/accounts?tab=invoices',
        module: 'orders',
        action: 'edit',
        settingsKey: 'accounts',
        icon: <FileProtectOutlined />,
      },
    ],
  },
  {
    key: 'settings',
    name: 'Admin Console',
    description: 'Roles, company settings and catalogue administration',
    color: '#434343',
    icon: <img className="cm-app-icon-image" src={adminIcon} alt="" aria-hidden="true" />,
    home: '/settings/company',
    match: [
      '/settings',
      dashboardPaths.settings,
      '/users/',
      '/user/',
      '/roles-permission',
      '/activity-logs',
      '/meta/',
      '/categories-keywords',
    ],
    items: [
      {
        label: 'Dashboard',
        dashboard: true,
        to: dashboardPaths.settings,
        adminOnly: true,
        icon: <DashboardOutlined />,
      },
      {
        label: 'Company & documents',
        to: '/settings/company',
        adminOnly: true,
        icon: <BankOutlined />,
      },
      {
        label: 'Document formats',
        to: '/settings/document-formats',
        adminOnly: true,
        icon: <FileTextOutlined />,
      },
      {
        label: 'Document types',
        to: '/settings/document-types',
        adminOnly: true,
        icon: <TagsOutlined />,
      },
      {
        section: 'Administration',
        label: 'Users',
        to: '/users/list',
        module: 'users',
        icon: <UserOutlined />,
      },
      {
        label: 'Roles & permissions',
        to: '/roles-permission/list',
        module: 'roles',
        icon: <SafetyCertificateOutlined />,
      },
      {
        label: 'Activity logs',
        to: '/activity-logs',
        module: 'activity',
        icon: <HistoryOutlined />,
      },
      {
        label: 'Godowns',
        to: '/settings/godowns',
        module: 'inventory',
        settingsKey: 'inventory',
        icon: <HomeOutlined />,
      },
      {
        section: 'Catalogue',
        label: 'Brands & Groups',
        to: '/meta/list',
        module: 'brands',
        icon: <TagsOutlined />,
      },
      {
        label: 'Categories & keywords',
        to: '/categories-keywords/list',
        module: 'categories',
        icon: <ClusterOutlined />,
      },
      {
        label: 'Vendors',
        to: '/settings/vendors',
        module: 'vendors',
        icon: <SolutionOutlined />,
      },
    ],
  },
  // {
  //   key: 'devops',
  //   name: 'Operations',
  //   description: 'Bulk imports, import jobs and maintenance tools',
  //   color: '#1677ff',
  //   icon: <ToolOutlined />,
  //   developerOnly: true,
  //   home: '/inventory/import',
  //   match: ['/inventory/import', '/bulk-import', '/jobs/', '/job/', '/settings/maintenance'],
  //   items: [
  //     {
  //       label: 'Bulk import',
  //       to: '/inventory/import',
  //       module: 'products',
  //       action: 'write',
  //       icon: <ImportOutlined />,
  //     },
  //     { label: 'Import jobs', to: '/jobs/list', module: 'jobs', icon: <CloudSyncOutlined /> },
  //     {
  //       label: 'Maintenance tools',
  //       to: '/settings/maintenance',
  //       icon: <ToolOutlined />,
  //     },
  //   ],
  // },
];

/** Screens without an app sidebar: the apps home and search. */
export const HOME_PATHS = ['/', '/apps', '/search'];

/** Apps and menu items this user may open. */
export function configuredApps(configuration, roles = []) {
  const admin = roles.some((r) => ADMIN_ROLES.includes(r));
  const entries = configuration?.entries || [];
  const isLocked = (entry) =>
    !admin &&
    (entry?.enabled === false || Boolean(entry?.lockedRoles?.some((role) => roles.includes(role))));
  const registry = [
    ...APPS,
    ...entries
      .filter(
        (e) =>
          e.custom &&
          !APPS.some(
            (app) => app.key === e.key || app.items.some((item) => item.settingsKey === e.key),
          ),
      )
      .map((e) => ({
        ...e,
        icon: <AppstoreOutlined />,
        match: [e.home.split('?')[0]],
        items: [{ label: e.name, to: e.home, module: e.module, icon: <AppstoreOutlined /> }],
      })),
  ];
  return registry
    .map((app) => {
      const saved = entries.find((e) => e.key === app.key);
      return {
        ...app,
        name:
          (app.key === 'crm' && saved?.name === 'CRM') ||
          (app.key === 'devops' && saved?.name === 'DevOps')
            ? app.name
            : saved?.name || app.name,
        locked: isLocked(saved),
        stockLocked:
          app.key === 'catalogue' && isLocked(entries.find((entry) => entry.key === 'inventory')),
        items: app.items.map((item) =>
          item.settingsKey
            ? { ...item, locked: isLocked(entries.find((entry) => entry.key === item.settingsKey)) }
            : item,
        ),
      };
    })
    .sort((a, b) => {
      const rank = (key) => {
        const i = entries.findIndex((e) => e.key === key);
        return i < 0 ? entries.length + APPS.findIndex((a) => a.key === key) : i;
      };
      return rank(a.key) - rank(b.key);
    });
}
// Route patterns come from the matched router entry, so a detail rule covers every ID.
export function routeRestricted(configuration, roles, routePath, search = '') {
  if (roles.some((role) => ADMIN_ROLES.includes(role))) return false;
  return (configuration?.routeRestrictions || []).some(({ path, lockedRoles }) => {
    const [pattern, query] = path.split('?');
    if (
      (dashboardRedirects[pattern] || pattern) !== routePath ||
      !lockedRoles.some((role) => roles.includes(role))
    )
      return false;
    if (!query) return true;
    const params = new URLSearchParams(search);
    return [...new URLSearchParams(query)].every(([key, value]) =>
      params.getAll(key).includes(value),
    );
  });
}

export function visibleApps(can, roles = [], configuration) {
  const admin = roles.some((r) => ADMIN_ROLES.includes(r));
  const allowed = (x) =>
    (!x.adminOnly || admin) && (!x.module || can(x.module, x.action || 'view'));
  return configuredApps(configuration, roles)
    .filter((app) => roles.includes(DEVELOPER_ROLE) || !isDeveloperPath(app.home))
    .map((app) => {
      const stockAccess = app.key === 'catalogue' && !app.stockLocked && can('inventory', 'view');
      const items = app.items
        .map((item) =>
          stockAccess && item.dashboard && !can('products', 'view')
            ? { ...item, module: 'inventory' }
            : item,
        )
        .filter(
          (i) =>
            !i.locked &&
            !routeRestricted(configuration, roles, ...i.to.split('?')) &&
            (!i.developerOnly || roles.includes(DEVELOPER_ROLE)) &&
            (app.key !== 'orders' ||
              can(i.settingsKey === 'purchase' ? 'purchase_orders' : 'orders', 'view')) &&
            (i.settingsKey !== 'inventory' || can('inventory', 'view')) &&
            allowed({ ...i, module: i.module || app.module, action: i.action }) &&
            (!i.settingsKey || i.settingsKey === 'purchase' || can(i.module, 'view')),
        );
      return {
        ...app,
        // Open the first accessible page when the default page is restricted.
        home:
          (['settings', 'crm', 'catalogue', 'orders'].includes(app.key) ||
            routeRestricted(configuration, roles, ...app.home.split('?'))) &&
          !items.some((item) => item.to === app.home)
            ? items[0]?.to
            : app.home,
        items,
      };
    })
    .filter(
      (app) =>
        app.items.length &&
        (!app.adminOnly || admin) &&
        (!app.module ||
          can(app.module, 'view') ||
          (app.key === 'orders' && can('purchase_orders', 'view')) ||
          (app.key === 'catalogue' && can('inventory', 'view')) ||
          (app.key === 'crm' && can('customers', 'view'))),
    );
}

const developerPaths = APPS.flatMap((app) =>
  app.developerOnly
    ? app.match
    : app.items.filter((item) => item.developerOnly).map((item) => item.to),
);

export function isDeveloperPath(url) {
  const [path] = url.split('?');
  return Boolean(
    developerPaths.some((prefix) =>
      prefix.endsWith('/')
        ? path.startsWith(prefix)
        : path === prefix || path.startsWith(prefix + '/'),
    ),
  );
}

const longest = (apps, pathname, key) => {
  let best = null;
  let bestLen = -1;
  for (const app of apps) {
    for (const m of app[key] || []) {
      if (pathname.startsWith(m) && m.length > bestLen) {
        best = app;
        bestLen = m.length;
      }
    }
  }
  return best;
};

/**
 * Which app a URL belongs to: an exact menu link first, then the app you are
 * already in if it opens this page, then the longest matching prefix.
 */
export function appForPath(pathname, apps = APPS, search = '', currentKey = null) {
  const here = pathname + (search || '');
  const exact =
    apps.find((app) => (app.items || []).some((i) => i.to === here)) ||
    apps.find((app) => (app.items || []).some((i) => i.to === pathname));
  if (exact) return exact;
  const owner = longest(apps, pathname, 'match');
  if (
    owner?.developerOnly ||
    (owner?.key === 'crm' && /^\/customers?(?:\/|$)/.test(pathname)) ||
    (owner?.key === 'orders' && DISPATCH_PATHS.some((prefix) => pathname.startsWith(prefix)))
  )
    return owner;
  const current = currentKey && apps.find((a) => a.key === currentKey);
  if (
    current &&
    [...(current.match || []), ...(current.shared || [])].some((m) => pathname.startsWith(m))
  )
    return current;
  return owner || longest(apps, pathname, 'shared');
}

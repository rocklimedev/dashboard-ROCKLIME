import crmIcon from '../assets/icons/crm@1024.png';
import quotationsIcon from '../assets/icons/quotations@1024.png';
import ordersIcon from '../assets/icons/orders@1024.png';
import inventoryIcon from '../assets/icons/operations@1024.png';
import purchaseIcon from '../assets/icons/purchase@1024.png';
import catalogueIcon from '../assets/icons/catalogue@1024.png';
import reportsIcon from '../assets/icons/reports@1024.png';
import adminIcon from '../assets/icons/admin@1024.png';
import './AppIcon.css';
import {
  AppstoreOutlined,
  UnorderedListOutlined,
  BellOutlined,
  PlusCircleOutlined,
  ClockCircleOutlined,
  CarOutlined,
  InboxOutlined,
  IdcardOutlined,
  HistoryOutlined,
  DatabaseOutlined,
  EditOutlined,
  HourglassOutlined,
  SwapOutlined,
  HomeOutlined,
  ShoppingOutlined,
  FileSearchOutlined,
  TeamOutlined,
  UserAddOutlined,
  TagsOutlined,
  ImportOutlined,
  ApartmentOutlined,
  ToolOutlined,
  WalletOutlined,
  FileDoneOutlined,
  DashboardOutlined,
  BarChartOutlined,
  FilePdfOutlined,
  FieldTimeOutlined,
  BankOutlined,
  SafetyOutlined,
  BookOutlined,
  ProjectOutlined,
  CheckSquareOutlined,
} from '@ant-design/icons';

export const DEVELOPER_ROLE = 'DEVELOPER';
export const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'DEVELOPER'];

const DISPATCH_PATHS = [
  '/orders/gate-passes',
  '/orders/delivery-challans',
  '/orders/dispatch',
  '/dispatch/',
  '/disptach',
];

export const APPS = [
  {
    key: 'crm',
    name: 'Deals',
    description: 'Enquiries, follow-ups and the sales pipeline, synced with Zoho Bigin',
    color: '#722ed1',
    icon: <img className="cm-app-icon-image" src={crmIcon} alt="" aria-hidden="true" />,
    module: 'crm',
    home: '/crm',
    match: ['/crm', '/customers', '/customer/'],
    shared: ['/cart/quotation', '/quotation/', '/order/'],
    items: [
      { label: 'Pipeline', to: '/crm', icon: <ProjectOutlined /> },
      { label: 'All deals', to: '/crm?view=list', icon: <UnorderedListOutlined /> },
      { label: 'Follow-ups', to: '/crm/follow-ups', icon: <CheckSquareOutlined /> },
      { label: 'New deal', to: '/crm?new=1', action: 'write', icon: <PlusCircleOutlined /> },
      {
        section: 'Customers',
        label: 'All customers',
        to: '/customers/list',
        module: 'customers',
        icon: <TeamOutlined />,
      },
      {
        label: 'Add customer',
        to: '/customer/add',
        module: 'customers',
        action: 'write',
        icon: <UserAddOutlined />,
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
    home: '/quotations/list',
    match: ['/quotations', '/quotation/', '/cart/quotation'],
    shared: ['/customer/'],
    items: [
      { label: 'All quotations', to: '/quotations/list', icon: <UnorderedListOutlined /> },
      { label: 'Follow-ups due', to: '/quotations/list?tab=FOLLOWUP', icon: <BellOutlined /> },
      {
        label: 'New quotation',
        to: '/cart/quotation',
        action: 'write',
        icon: <PlusCircleOutlined />,
      },
    ],
  },
  {
    key: 'orders',
    name: 'Orders',
    description: 'Confirm orders, reserve stock, track every order',
    color: '#c41d7f',
    icon: <img className="cm-app-icon-image" src={ordersIcon} alt="" aria-hidden="true" />,
    module: 'orders',
    home: '/orders/list',
    match: ['/orders/list', '/orders/from-quotation', '/order/', '/cart/order', ...DISPATCH_PATHS],
    shared: ['/customer/', '/quotation/'],
    items: [
      { label: 'All orders', to: '/orders/list', icon: <UnorderedListOutlined /> },
      { label: 'Late orders', to: '/orders/list?tab=LATE', icon: <ClockCircleOutlined /> },
      { label: 'To dispatch', to: '/orders/list?tab=TODISPATCH', icon: <CarOutlined /> },
      { label: 'Out for delivery', to: '/orders/list?tab=TRANSIT', icon: <FieldTimeOutlined /> },
      {
        label: 'Order from quotation',
        to: '/orders/from-quotation',
        action: 'write',
        icon: <FileDoneOutlined />,
      },
      {
        label: 'New order (blank)',
        to: '/cart/order',
        action: 'write',
        icon: <PlusCircleOutlined />,
      },
      {
        section: 'Dispatch',
        label: 'Gate passes',
        to: '/orders/gate-passes',
        module: 'orders',
        icon: <IdcardOutlined />,
      },
      {
        label: 'Delivery Challans',
        to: '/orders/delivery-challans',
        module: 'orders',
        icon: <FileDoneOutlined />,
      },
      {
        label: 'Dispatch history',
        to: '/orders/dispatch/all',
        module: 'orders',
        icon: <HistoryOutlined />,
      },
    ],
  },
  {
    key: 'inventory',
    name: 'Inventory',
    description: 'Receiving, dispatch and live stock',
    color: '#08979c',
    icon: <img className="cm-app-icon-image" src={inventoryIcon} alt="" aria-hidden="true" />,
    module: 'inventory',
    home: '/inventory',
    match: ['/inventory'],
    shared: ['/order/', '/orders/list', '/product/', '/po/'],
    items: [
      { label: 'Today', to: '/inventory', icon: <HomeOutlined /> },
      { section: 'Stock', label: 'Live stock', to: '/inventory/list', icon: <DatabaseOutlined /> },
      {
        label: 'Receive goods',
        to: '/inventory/receive',
        module: 'purchase_orders',
        icon: <InboxOutlined />,
      },
      { label: 'Counts', to: '/inventory/stock-workspace', activePrefix: '/inventory/counts/', icon: <EditOutlined /> },
      {
        label: 'Waiting for stock',
        to: '/inventory/list?tab=backorders',
        icon: <HourglassOutlined />,
      },
      { label: 'Stock Register', to: '/inventory/list?tab=register', icon: <SwapOutlined /> },
      { label: 'Godowns', to: '/inventory/list?tab=godowns', icon: <BankOutlined /> },
    ],
  },
  {
    key: 'purchase',
    name: 'Purchase',
    description: 'Vendor quotes and purchase orders',
    color: '#d48806',
    icon: <img className="cm-app-icon-image" src={purchaseIcon} alt="" aria-hidden="true" />,
    module: 'purchase_orders',
    home: '/purchase-manager',
    match: ['/purchase-manager', '/po/', '/fgs/', '/cart/purchase-order'],
    items: [
      { label: 'Purchase orders', to: '/purchase-manager', icon: <ShoppingOutlined /> },
      {
        label: 'New purchase order',
        to: '/cart/purchase-order',
        action: 'write',
        icon: <PlusCircleOutlined />,
      },
      {
        label: 'Vendor quote (FGS)',
        to: '/fgs/add',
        module: 'field_guided_sheets',
        action: 'write',
        icon: <FileSearchOutlined />,
      },
    ],
  },
  {
    key: 'catalogue',
    name: 'Catalogue',
    description: 'Products, inventory and brand catalogues',
    color: '#531dab',
    icon: <img className="cm-app-icon-image" src={catalogueIcon} alt="" aria-hidden="true" />,
    module: 'products',
    home: '/category-selector',
    match: ['/catalogues', '/inventory/products', '/category-selector', '/store/', '/product/'],
    items: [
      { label: 'Products', to: '/category-selector', icon: <AppstoreOutlined /> },
      {
        label: 'Inventory',
        to: '/inventory/products',
        module: 'products',
        action: 'edit',
        icon: <ToolOutlined />,
      },
      { label: 'Brand catalogues', to: '/catalogues', icon: <BookOutlined /> },
      { label: 'Add product', to: '/product/add', action: 'write', icon: <PlusCircleOutlined /> },
    ],
  },
  {
    key: 'reports',
    name: 'Command Center',
    description: 'Sales dashboard, reports, and accounts',
    color: '#7cb305',
    icon: <img className="cm-app-icon-image" src={reportsIcon} alt="" aria-hidden="true" />,
    home: '/reports/list',
    match: ['/reports', '/dashboard', '/my-day', '/accounts'],
    shared: ['/order/'],
    items: [
      { label: 'My day', to: '/my-day', icon: <FieldTimeOutlined /> },
      { label: 'Sales dashboard', to: '/dashboard', module: 'orders', icon: <DashboardOutlined /> },
      { label: 'All reports', to: '/reports/list', icon: <BarChartOutlined /> },
      {
        section: 'Accounts',
        label: 'Money due',
        to: '/accounts',
        module: 'orders',
        action: 'edit',
        settingsKey: 'accounts',
        icon: <WalletOutlined />,
      },
      {
        label: 'Payments received',
        to: '/accounts?tab=payments',
        module: 'orders',
        action: 'edit',
        settingsKey: 'accounts',
        icon: <BankOutlined />,
      },
      {
        label: 'Tax invoices',
        to: '/accounts?tab=invoices',
        module: 'orders',
        action: 'edit',
        settingsKey: 'accounts',
        icon: <FileDoneOutlined />,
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
      '/users/',
      '/user/',
      '/roles-permission',
      '/activity-logs',
      '/meta/',
      '/categories-keywords',
    ],
    items: [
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
        icon: <FilePdfOutlined />,
      },
      {
        label: 'Printable reports',
        to: '/settings/printable-reports',
        icon: <FilePdfOutlined />,
      },
      {
        section: 'Administration',
        label: 'Users',
        to: '/users/list',
        module: 'users',
        icon: <TeamOutlined />,
      },
      {
        label: 'Roles & permissions',
        to: '/roles-permission/list',
        module: 'roles',
        icon: <SafetyOutlined />,
      },
      {
        label: 'Activity logs',
        to: '/activity-logs',
        module: 'activity',
        icon: <HistoryOutlined />,
      },
      {
        section: 'Catalogue',
        label: 'Brands, groups & vendors',
        to: '/meta/list',
        module: 'brands',
        icon: <TagsOutlined />,
      },
      {
        label: 'Categories & keywords',
        to: '/categories-keywords/list',
        module: 'categories',
        icon: <ApartmentOutlined />,
      },
      {
        label: 'Vendor list',
        to: '/settings/vendors',
        module: 'vendors',
        icon: <TeamOutlined />,
      },
    ],
  },
  {
    key: 'devops',
    name: 'DevOps',
    description: 'Bulk imports, import jobs and maintenance tools',
    color: '#1677ff',
    icon: <ToolOutlined />,
    developerOnly: true,
    home: '/inventory/import',
    match: ['/inventory/import', '/bulk-import', '/jobs/', '/job/', '/settings/maintenance'],
    items: [
      {
        label: 'Bulk import',
        to: '/inventory/import',
        module: 'products',
        action: 'write',
        icon: <ImportOutlined />,
      },
      { label: 'Import jobs', to: '/jobs/list', module: 'jobs', icon: <HistoryOutlined /> },
      {
        label: 'Maintenance tools',
        to: '/settings/maintenance',
        icon: <ToolOutlined />,
      },
    ],
  },
];

/** Screens without an app sidebar: the apps home and search. */
export const HOME_PATHS = ['/', '/apps', '/search'];

/** Apps and menu items this user may open. */
export function configuredApps(configuration, roles = []) {
  const admin = roles.some((r) => ADMIN_ROLES.includes(r));
  const entries = configuration?.entries || [];
  const isLocked = (entry) => !admin &&
    (entry?.enabled === false || Boolean(entry?.lockedRoles?.some((role) => roles.includes(role))));
  const registry = [
    ...APPS,
    ...entries
      .filter((e) => e.custom && !APPS.some((app) =>
        app.key === e.key || app.items.some((item) => item.settingsKey === e.key),
      ))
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
        name: app.key === 'crm' && saved?.name === 'CRM' ? app.name : saved?.name || app.name,
        locked: isLocked(saved),
        items: app.items.map((item) => item.settingsKey
          ? { ...item, locked: isLocked(entries.find((entry) => entry.key === item.settingsKey)) }
          : item),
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
export function visibleApps(can, roles = [], configuration) {
  const admin = roles.some((r) => ADMIN_ROLES.includes(r));
  const allowed = (x) =>
    (!x.adminOnly || admin) && (!x.module || can(x.module, x.action || 'view'));
  return configuredApps(configuration, roles)
    .filter((app) => roles.includes(DEVELOPER_ROLE) || !isDeveloperPath(app.home))
    .map((app) => {
      const items = app.items.filter((i) =>
        !i.locked && allowed({ ...i, module: i.module || app.module, action: i.action }) &&
        (!i.settingsKey || can(i.module, 'view')),
      );
      return {
        ...app,
        // Open the first accessible page when the default page is restricted.
        home:
          ['settings', 'crm'].includes(app.key) && !items.some((item) => item.to === app.home)
            ? items[0]?.to
            : app.home,
        items,
      };
    })
    .filter(
      (app) =>
        app.items.length && (!app.adminOnly || admin) &&
        (!app.module || can(app.module, 'view') || (app.key === 'crm' && can('customers', 'view'))),
    );
}

export function isDeveloperPath(url) {
  const [path] = url.split('?');
  return Boolean(
    APPS.find((app) => app.developerOnly).match.some((prefix) =>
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

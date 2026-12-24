import { lazy } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import ZohoConnectionGate from '../../components/CRM/ZohoConnectionGate';
import {
  FaHome,
  FaTags,
  FaFileAlt,
  FaUsers,
  FaThLarge,
  FaUser,
  FaListUl,
  FaIdCard,
  FaBoxOpen,
  MdOutlineInventory2,
  MdLocalActivity,
  FaShoppingCart,
  FaStore,
} from '../../components/Common/AppIcons.js';

const CategoryManagement = lazy(() => import('../../concepts/Products/CategoryManagement'));
const PurchaseManagement = lazy(() => import('../../concepts/PO/PurchaseManagement'));
const Product = lazy(() => import('../../concepts/Products/Product'));
const OrderWrapper = lazy(() => import('../../concepts/Order/OrderWrapper'));
const QuotationList = lazy(() => import('../../concepts/Quotation/QuotationList'));
const StockPage = lazy(() => import('../../concepts/Stock/StockPage'));
const StockRegisterPage = lazy(() =>
  import('../../concepts/Stock/StockPage').then(({ StockRegisterPage }) => ({
    default: StockRegisterPage,
  })),
);
const GodownsPage = lazy(() =>
  import('../../concepts/Stock/StockPage').then(({ GodownsPage }) => ({ default: GodownsPage })),
);
const SingleCountPage = lazy(() =>
  import('../../concepts/Stock/StockPage').then(({ SingleCountPage }) => ({
    default: SingleCountPage,
  })),
);
const CountWorkspacePage = lazy(() =>
  import('../../concepts/Stock/StockPage').then(({ CountWorkspacePage }) => ({
    default: CountWorkspacePage,
  })),
);
const UserList = lazy(() => import('../../concepts/User/UserList'));
const RolePermission = lazy(() => import('../../concepts/RBAC/RolePermission'));
const CustomerList = lazy(() => import('../../concepts/Customers/CustomerList'));
const BrandList = lazy(() => import('../../concepts/Brands/BrandsList'));
const ReportsPage = lazy(() => import('../../concepts/Reports/ReportsHub'));
const ActivityLogsPage = lazy(() => import('../../concepts/Activity/page'));
const DispatchHistory = lazy(() => import('../../concepts/Order/DispatchHistory'));
import { APPS, dashboardPaths } from '../../apps/registry';
const Operations = lazy(() => import('../../concepts/Operations/Operations'));
const AppsHome = lazy(() => import('../../apps/AppsHome'));
const ReceiveGoods = lazy(() => import('../../concepts/Operations/ReceiveGoods'));
const OrderFromQuotation = lazy(() => import('../../concepts/Order/OrderFromQuotation'));
const Catalogues = lazy(() => import('../../concepts/Catalogue/Catalogues'));
const CrmBoard = lazy(() => import('../../concepts/CRM/CrmBoard'));
const DealFiles = lazy(() => import('../../concepts/CRM/DealFiles'));
const DealDocumentForm = lazy(() => import('../../concepts/CRM/DealDocumentForm'));
const DealDetails = lazy(() => import('../../concepts/CRM/DealDetails'));
const CrmFollowUps = lazy(() => import('../../concepts/CRM/CrmFollowUps'));
const CrmSettings = lazy(() => import('../../concepts/CRM/CrmSettings'));
const CatalogueViewer = lazy(() => import('../../concepts/Catalogue/CatalogueViewer'));
const MyDayPage = lazy(() => import('../../components/Home/MyDayPage'));
const AppDashboard = lazy(() => import('../../apps/dashboard/AppDashboard'));

// One dashboard per app. Permissions follow the app's module.
const appDashboardRoutes = APPS.map((app) => ({
  path: dashboardPaths[app.key] || `/analytics/${app.key}`,
  name: `${app.name} dashboard`,
  isSidebarActive: false,
  element: <AppDashboard appKey={app.key} />,
}));

// ============================================================
// SIDEBAR ROUTES
// ============================================================

/** Old /operations addresses (bookmarks, links in emails) open the same page under /inventory. */
const LegacyOperationsRedirect = () => {
  const { pathname, search, hash } = useLocation();
  return (
    <Navigate to={`${pathname.replace(/^\/operations/, '/inventory')}${search}${hash}`} replace />
  );
};

export const sidebarRoutes = [
  ...appDashboardRoutes,
  {
    path: '/',
    name: 'Apps',
    icon: <FaHome />,
    isSidebarActive: true,
    element: <AppsHome />,
  },
  {
    path: '/orders/from-quotation',
    name: 'Dispatch from quotation',
    isSidebarActive: false,
    element: <OrderFromQuotation />,
  },
  {
    path: '/crm',
    name: 'Deals',
    isSidebarActive: false,
    element: (
      <ZohoConnectionGate>
        <CrmBoard />
      </ZohoConnectionGate>
    ),
  },
  {
    path: '/crm/deals/:id/documents/create',
    name: 'Create deal document',
    isSidebarActive: false,
    element: <ZohoConnectionGate><DealDocumentForm mode="create" /></ZohoConnectionGate>,
  },
  {
    path: '/crm/deals/:id/documents/upload',
    name: 'Upload deal document',
    isSidebarActive: false,
    element: <ZohoConnectionGate><DealDocumentForm mode="upload" /></ZohoConnectionGate>,
  },
  {
    path: '/crm/deals/:id',
    name: 'Deal details',
    isSidebarActive: false,
    element: (
      <ZohoConnectionGate>
        <DealDetails />
      </ZohoConnectionGate>
    ),
  },
  {
    path: '/crm/files',
    name: 'File Manager',
    isSidebarActive: false,
    element: (
      <ZohoConnectionGate>
        <DealFiles />
      </ZohoConnectionGate>
    ),
  },
  {
    path: '/crm/follow-ups',
    name: 'Follow-ups',
    isSidebarActive: false,
    element: (
      <ZohoConnectionGate>
        <CrmFollowUps />
      </ZohoConnectionGate>
    ),
  },
  {
    path: '/crm/settings',
    name: 'Bigin connection',
    isSidebarActive: false,
    element: <CrmSettings />,
  },
  {
    path: '/catalogues',
    name: 'Brand catalogues',
    isSidebarActive: false,
    element: <Catalogues />,
  },
  {
    path: '/catalogues/:id',
    name: 'Catalogue',
    isSidebarActive: false,
    element: <CatalogueViewer />,
  },
  { path: '/my-day', name: 'My day', isSidebarActive: false, element: <MyDayPage /> },
  // Inventory app
  {
    path: '/inventory/stock-entry',
    name: 'Stock entry',
    isSidebarActive: false,
    element: <SingleCountPage />,
  },
  {
    path: '/inventory/stock-workspace',
    name: 'Counts',
    isSidebarActive: false,
    element: <CountWorkspacePage />,
  },
  {
    path: '/inventory/receive',
    name: 'Receive goods',
    isSidebarActive: false,
    element: <ReceiveGoods />,
  },
  {
    path: '/operations',
    name: 'Inventory (old address)',
    isSidebarActive: false,
    element: <LegacyOperationsRedirect />,
  },
  {
    path: '/operations/*',
    name: 'Inventory (old address)',
    isSidebarActive: false,
    element: <LegacyOperationsRedirect />,
  },
  {
    path: '/dashboard',
    name: 'My day',
    icon: <FaHome />,
    isSidebarActive: false,
    element: <Navigate to="/my-day" replace />,
  },

  {
    path: '/catalogue',
    name: 'Products',
    element: <Product />,
    icon: <FaThLarge />,
    isSidebarActive: true,
  },

  {
    path: '/quotations/sanitary',
    name: 'Sanitary quotations',
    icon: <FaTags />,
    element: <QuotationList key="sanitary" quotationType="sanitary" />,
    isSidebarActive: true,
  },
  {
    path: '/quotations/tiles',
    name: 'Tiles quotations',
    icon: <FaTags />,
    element: <QuotationList key="tiles" quotationType="tiles" />,
    isSidebarActive: true,
  },
  {
    path: '/quotations/list',
    name: 'Quotations',
    icon: <FaTags />,
    element: <QuotationList />,
    isSidebarActive: false,
  },

  {
    path: '/orders/list',
    name: 'Orders',
    icon: <FaFileAlt />,
    element: <OrderWrapper />,
    isSidebarActive: true,
  },
  {
    path: '/orders/dispatch/all',
    name: 'Dispatch History',
    icon: <FaFileAlt />,
    element: <DispatchHistory />,
    isSidebarActive: true,
  },
  {
    path: '/purchase-manager',
    name: 'Purchase Manager',
    icon: <FaShoppingCart />,
    element: <PurchaseManagement />,
    isSidebarActive: true,
  },

  {
    path: '/inventory/counts/:id',
    name: 'Stock Count Workspace',
    isSidebarActive: false,
    element: <CountWorkspacePage />,
  },

  {
    path: '/inventory/stock-register',
    name: 'Stock Register',
    isSidebarActive: false,
    element: <StockRegisterPage />,
  },

  {
    path: '/inventory/list',
    name: 'Inventory',
    icon: <MdOutlineInventory2 />,
    isSidebarActive: true,
    element: <StockPage />,
  },

  {
    path: '/customers/list',
    name: 'Customers',
    icon: <FaUsers />,
    isSidebarActive: true,
    element: <CustomerList />,
  },

  {
    path: '/reports/list',
    name: 'Command Center',
    icon: <FaListUl />,
    isSidebarActive: true,
    element: <ReportsPage />,
  },
  {
    path: '/reports/pdf',
    name: 'Reports',
    isSidebarActive: false,
    element: <ReportsPage printable />,
  },
  {
    path: '/settings/printable-reports',
    name: 'Reports',
    isSidebarActive: false,
    element: <Navigate to="/reports/pdf" replace />,
  },
  {
    path: '/settings/maintenance',
    name: 'Maintenance tools',
    icon: <FaBoxOpen />,
    isSidebarActive: true,
    element: <Operations />,
  },
  {
    path: '#',
    name: 'Master Data',
    icon: <FaBoxOpen />,
    isSidebarActive: true,

    submenu: [
      {
        path: '/users/list',
        name: 'Users',
        icon: <FaUser />,
        isSidebarActive: true,
        element: <UserList />,
      },

      {
        path: '/meta/list',
        name: 'Meta',
        icon: <FaStore />,
        isSidebarActive: true,
        element: <BrandList />,
      },
      {
        path: '/settings/godowns',
        name: 'Godowns',
        isSidebarActive: false,
        element: <GodownsPage />,
      },
      {
        path: '/settings/vendors',
        name: 'Vendor list',
        isSidebarActive: false,
        element: <BrandList vendorsOnly />,
      },

      {
        path: '/categories-keywords/list',
        name: 'Categories',
        icon: <FaThLarge />,
        element: <CategoryManagement />,
        isSidebarActive: true,
      },

      {
        path: '/activity-logs',
        name: 'Activity Logs',
        icon: <MdLocalActivity />,
        isSidebarActive: true,
        element: <ActivityLogsPage />,
      },

      {
        path: '/roles-permission/list',
        name: 'Roles & Permissions',
        icon: <FaIdCard />,
        isSidebarActive: true,
        element: <RolePermission />,
      },
    ],
  },
];

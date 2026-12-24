import { Navigate } from 'react-router-dom';
import { lazy } from 'react';
// src/routes/orderRoutes.js
import { FaFileAlt } from '../../components/Common/AppIcons.js';
const AddNewOrder = lazy(() => import('../../concepts/Order/AddNewOrder'));
const OrderPage = lazy(() => import('../../concepts/Order/Orderpage'));
const OrderWrapper = lazy(() => import('../../concepts/Order/OrderWrapper'));
const CreateDispatch = lazy(() => import('../../concepts/Order/CreateDispatch'));
const DispatchDetails = lazy(() => import('../../concepts/Order/DispatchDetails'));
const DispatchHistory = lazy(() => import('../../concepts/Order/DispatchHistory'));
const InvoiceDetails = lazy(() => import('../../concepts/Order/InvoiceDetails'));
const DeliveryChallans = lazy(() => import('../../concepts/Order/DeliveryChallans'));
const DeliveryChallanDetails = lazy(() =>
  import('../../concepts/Order/DeliveryChallans').then(({ DeliveryChallanDetails }) => ({
    default: DeliveryChallanDetails,
  })),
);

const CreditNotes = lazy(() => import('../../concepts/Order/CreditNotes'));
const GatePasses = lazy(() => import('../../concepts/Order/GatePasses'));
const GatePassPage = lazy(() =>
  import('../../concepts/Order/GatePasses').then(({ GatePassPage }) => ({ default: GatePassPage })),
);
const GatePassForm = lazy(() => import('../../concepts/Order/GatePassForm'));

export const orderRoutes = [
  {
    path: '/orders/credit-notes',
    name: 'Credit notes',
    isSidebarActive: false,
    element: <CreditNotes />,
  },
  {
    path: '/orders/credit-notes/new',
    name: 'New credit note',
    isSidebarActive: false,
    element: <CreditNotes create />,
  },
  {
    path: '/orders/credit-notes/:id',
    name: 'Credit note details',
    isSidebarActive: false,
    element: <CreditNotes />,
  },
  {
    path: '/orders/dispatch/create',
    name: 'Create dispatch',
    isSidebarActive: false,
    element: <CreateDispatch />,
  },
  {
    path: '/orders/delivery-challans',
    name: 'Delivery Challans',
    isSidebarActive: false,
    element: <DeliveryChallans />,
  },
  {
    path: '/orders/delivery-challans/:id',
    name: 'Delivery Challan Details',
    isSidebarActive: false,
    element: <DeliveryChallanDetails />,
  },
  {
    path: '/order/invoices/:id',
    name: 'Invoice details',
    isSidebarActive: false,
    element: <InvoiceDetails />,
  },
  {
    path: '/orders/gate-passes',
    name: 'Gate passes',
    isSidebarActive: false,
    element: <GatePasses />,
  },
  {
    path: '/orders/gate-passes/new',
    name: 'New gate pass',
    isSidebarActive: false,
    element: <GatePassForm />,
  },
  {
    path: '/orders/gate-passes/:id',
    name: 'Gate pass details',
    isSidebarActive: false,
    element: <GatePassPage />,
  },
  {
    path: '/orders/gate-passes/:id/edit',
    name: 'Edit gate pass',
    isSidebarActive: false,
    element: <GatePassForm />,
  },
  {
    path: '/dispatch/:dispatchId',
    name: 'Dispatch Details',
    element: <DispatchDetails />,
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
    path: '/order/add',
    name: 'Dispatch from quotation',
    icon: <FaFileAlt />,
    isSidebarActive: false,
    element: <Navigate to="/orders/from-quotation" replace />,
  },
  {
    path: '/order/:id',
    name: 'Order Details',
    icon: <FaFileAlt />,
    isSidebarActive: false,
    element: <OrderPage />,
  },
  {
    path: '/order/:id/edit',
    name: 'Edit Order',
    icon: <FaFileAlt />,
    isSidebarActive: false,
    element: <AddNewOrder />,
  },
  {
    path: '/orders/dispatch/all',
    name: 'Dispatch History',
    icon: <FaFileAlt />,
    element: <DispatchHistory />,
    isSidebarActive: true,
  },
];

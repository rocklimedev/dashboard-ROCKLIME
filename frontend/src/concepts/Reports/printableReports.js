import dayjs from 'dayjs';
import { productCompanyCode } from '../../components/Quotation/productSyncHelpers';
import { generateQuotationReportPDF } from '../../components/Reports/generateQuotationReport';
import { generateOrderReportPDF } from '../../components/Reports/generateOrderReport';
import { generatePOReportPDF } from '../../components/Reports/generatePOReport';
import { generateInventoryReportPDF } from '../../components/Reports/generateInventoryReport';
import { generateLowStockReportPDF } from '../../components/Reports/lowStockReport';
export const date = (value) => (value ? dayjs(value).format('DD/MM/YYYY') : '—');
const stockRow = (r) => ({
  Product: r.name,
  'Company code': productCompanyCode(r) || '—',
  Quantity: Number(r.quantity || 0),
  Updated: date(r.updatedAt),
});
export const printableReports = [
  {
    key: 'order',
    title: 'Order report',
    module: 'orders',
    description: 'Sales orders by customer, date and status',
    dateField: 'createdAt',
    pdf: generateOrderReportPDF,
    project: (r) => ({
      Order: r.orderNo,
      Date: date(r.createdAt),
      Customer: r.customer?.name || 'Walk-in',
      Status: r.status,
      Amount: Number(r.finalAmount || 0),
    }),
  },
  {
    key: 'quotation',
    title: 'Quotation report',
    module: 'quotations',
    description: 'Quotation references, customers and values',
    dateField: 'quotation_date',
    pdf: generateQuotationReportPDF,
    project: (r) => ({
      Quotation: r.reference_number || r.referenceNumber,
      Date: date(r.quotation_date),
      Customer: r.customerName,
      Status: r.status,
      Amount: Number(r.finalAmount ?? r.totalAmount ?? r.amount ?? 0),
    }),
  },
  {
    key: 'po',
    title: 'Purchase order report',
    module: 'purchase_orders',
    description: 'Vendor orders, status and amounts',
    dateField: 'orderDate',
    pdf: generatePOReportPDF,
    project: (r) => ({
      'Purchase order': r.poNumber,
      Date: date(r.orderDate),
      Vendor: r.vendor?.vendorName || r.vendorName,
      Status: r.status,
      Amount: Number(r.totalAmount || 0),
    }),
  },
  {
    key: 'stock',
    title: 'Stock report',
    module: 'products',
    description: 'Current stock, monthly report and custom builder',
    dateField: 'createdAt',
    pdf: generateInventoryReportPDF,
    project: stockRow,
  },
  {
    key: 'lowstock',
    title: 'Low stock alert',
    module: 'products',
    description: 'Products at the low stock threshold of 10',
    pdf: generateLowStockReportPDF,
    project: stockRow,
  },
];

import dayjs from 'dayjs';
import { productCompanyCode } from '../Quotation/productSyncHelpers.js';
import { generatePDF } from './reportPdf.js';

const date = (value) => (value ? dayjs(value).format('DD MMM YYYY') : '—');
const titles = {
  order: 'Order report',
  quotation: 'Quotation report',
  po: 'Purchase order report',
  stock: 'Stock report',
  lowstock: 'Low stock alert',
};
export function printablePdf(key, records, start, end) {
  const period =
    start && end
      ? start + ' to ' + end
      : key === 'lowstock'
        ? 'Stock threshold · 10 units'
        : key === 'stock'
          ? 'Current inventory'
          : 'All time';
  const rows = records.map((r, index) => {
    const serial = { 'S.No': index + 1 };
    if (key === 'order')
      return {
        ...serial,
        Order: r.orderNo,
        Date: date(r.createdAt),
        Customer: r.customer?.name || 'Walk-in',
        Status: r.status,
        Amount: r.finalAmount,
      };
    if (key === 'quotation')
      return {
        ...serial,
        Quotation: r.reference_number || r.referenceNumber,
        Date: date(r.quotation_date),
        Customer: r.customerName,
        'Created by': r.createdByName,
        Status: r.status,
        Amount: r.finalAmount ?? r.totalAmount ?? r.amount,
      };
    if (key === 'po')
      return {
        ...serial,
        'Purchase order': r.poNumber || r.id,
        Date: date(r.orderDate),
        Vendor: r.vendor?.vendorName || r.vendorName,
        Status: r.status,
        Amount: r.totalAmount,
      };
    const stock = Number(r.quantity || 0);
    const price = r.metaDetails?.find(
      (m) =>
        m.id === '9ba862ef-f993-4873-95ef-1fef10036aa5' ||
        m.slug?.replace(/[_ -]/g, '').toLowerCase() === 'sellingprice',
    )?.value;
    return {
      ...serial,
      Product: r.name,
      'Company code': productCompanyCode(r),
      'Selling Price': price,
      Stock: stock,
      Status: stock === 0 ? 'Out' : stock <= 20 ? 'Low' : 'In stock',
      Updated: date(r.updatedAt),
    };
  });
  return generatePDF(rows, titles[key], period);
}

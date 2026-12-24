import { printablePdf } from './printablePdf';

export const generateOrderReportPDF = (rows, startDate, endDate) =>
  printablePdf('order', rows, startDate, endDate);

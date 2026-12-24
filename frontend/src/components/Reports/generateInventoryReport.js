import { printablePdf } from './printablePdf';

export const generateInventoryReportPDF = (rows, startDate, endDate) =>
  printablePdf('stock', rows, startDate, endDate);

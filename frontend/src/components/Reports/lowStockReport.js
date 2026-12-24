import { printablePdf } from './printablePdf';

export const generateLowStockReportPDF = (rows, startDate, endDate) =>
  printablePdf('lowstock', rows, startDate, endDate);

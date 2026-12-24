import { printablePdf } from './printablePdf';

export const generatePOReportPDF = (rows, startDate, endDate) =>
  printablePdf('po', rows, startDate, endDate);

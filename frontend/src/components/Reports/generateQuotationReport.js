import { printablePdf } from './printablePdf';

export const generateQuotationReportPDF = (rows, startDate, endDate) =>
  printablePdf('quotation', rows, startDate, endDate);

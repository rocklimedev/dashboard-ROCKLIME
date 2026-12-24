// src/data/helpers.js

import { generatePDF } from '../components/Reports/reportPdf';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { toast } from 'sonner';

const generateExcel = (data, title) => {
  if (!data || data.length === 0) {
    toast.warning('No data to export');
    return;
  }
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveAs(new Blob([excelBuffer]), `${title.replace(/[^a-z0-9]/gi, '_')}.xlsx`);
};

export { generatePDF, generateExcel };

import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parse, combine } from './pricingWorkbook.mjs';

test('a workbook keeps tab-specific mappings, formatted codes and original Excel lines', () => {
  const book = XLSX.utils.book_new();
  const first = XLSX.utils.aoa_to_sheet([
    ['SKU', 'Price'],
    ['A', 25],
  ]);
  const second = XLSX.utils.aoa_to_sheet([['Rate', 'Company code'], [], [30, 7]]);
  second.B3.z = '0000';
  XLSX.utils.book_append_sheet(book, first, 'Taps');
  XLSX.utils.book_append_sheet(book, second, 'Bath');
  const input = XLSX.read(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }), {
    type: 'buffer',
    raw: true,
  });
  const sheets = input.SheetNames.map((name) => parse(input, name));
  assert.deepEqual(combine(input, sheets), {
    body: {
      by: 'mixed',
      rows: [
        { by: 'product', code: 'A', price: '25' },
        { by: 'company', code: '0007', price: '30' },
      ],
    },
    locations: [
      { sheet: 'Taps', line: 2 },
      { sheet: 'Bath', line: 3 },
    ],
  });
  assert.deepEqual(combine(input, [sheets[1]]).body, {
    by: 'company',
    rows: [{ code: '0007', price: '30' }],
  });
});
test('optional worksheet product names accompany missing codes', () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['Product Code', 'New Selling Price', 'Product Name'],
      ['A', 70, ' Mixer '],
    ]),
    'Items',
  );
  const sheet = parse(book, 'Items');
  assert.equal(combine(book, [sheet]).body.rows[0].name, 'Mixer');
});

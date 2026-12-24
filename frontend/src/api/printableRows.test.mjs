import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPrintableRows } from './printableRows.js';

test('printable reports collect all pages even when the server caps the limit', async () => {
  for (const key of ['order', 'po', 'quotation', 'stock', 'lowstock']) {
    const pages = [];
    const result = await loadPrintableRows(
      key,
      async ({ params }) => {
        pages.push(params.page);
        const batch = params.page === 1 ? [1, 2] : [3];
        if (key === 'lowstock') assert.equal(params.threshold, 10);
        const field = key === 'lowstock' ? 'products' : 'data';
        return { data: { [field]: batch, pagination: { total: 3 } } };
      },
      new AbortController().signal,
    );
    assert.deepEqual(pages, [1, 2]);
    assert.deepEqual(result.data, [1, 2, 3]);
  }
});

test('failed or incomplete pages never export partial results', async () => {
  for (const last of [
    { error: { status: 403 } },
    { data: { data: [], pagination: { total: 2 } } },
  ]) {
    const response = await loadPrintableRows(
      'order',
      async ({ params }) =>
        params.page === 1 ? { data: { data: [1], pagination: { total: 2 } } } : last,
      new AbortController().signal,
    );
    assert.ok(response.error);
    assert.equal(response.data, undefined);
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require.resolve('../modules/settings/settings.service');
require.cache[service] = { id: service, filename: service, loaded: true, exports: {} };
const { renderDispatchList } = require('../modules/orders/dispatch-list');

for (const count of [3, 36]) {
  test('internal dispatch list with ' + count + ' products', async () => {
    const buffer = await renderDispatchList({
      order: {
        orderNo: 'SO-1048',
        status: 'PARTIALLY_DISPATCHED',
        dueDate: '2026-12-20',
        finalAmount: 125000,
      },
      customer: { name: 'Sample Builders', mobileNumber: '9876543210' },
      shipTo: { street: 'Site 12, Green Park', city: 'Mumbai' },
      lines: Array.from({ length: count }, (_, i) => ({
        productId: 'P' + i,
        name: 'Wall mounted basin mixer',
        code: 'MX-' + i,
        ordered: 12,
        dispatched: 4,
        needed: 8,
        reserved: 5,
        reservedAt: 'Main godown: 5',
      })),
      history:
        count === 3
          ? [
              {
                dispatchNumber: 1,
                dispatchDate: '2026-12-12',
                status: 'DISPATCHED',
                items: [{ quantity: 12 }],
                vehicleNo: 'MH 01 AB 1234',
                carrier: 'Local transport',
                totalAmount: 24000,
              },
            ]
          : [],
    });
    const { getDocument } =
      await import('../../frontend-v2/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
    const pdf = await getDocument({ data: new Uint8Array(buffer), useSystemFonts: true }).promise;
    try {
      let content = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const text = (await page.getTextContent()).items.map((item) => item.str).join(' ');
        assert.match(text, /Internal dispatch list/);
        content += text;
      }
      assert.equal((content.match(/Wall mounted basin mixer/g) || []).length, count);
      assert.match(content, /3 waiting/);
      assert.match(content, count === 3 ? /MH 01 AB 1234/ : /No dispatches recorded/);
      assert.equal(pdf.numPages > 1, count > 3);
    } finally {
      await pdf.destroy();
    }
  });
}

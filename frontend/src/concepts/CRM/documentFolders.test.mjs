import test from 'node:test';
import assert from 'node:assert/strict';
import { documentChecklist, documentFolders } from './documentFolders.mjs';

test('empty and inaccessible groups produce no folders', () => {
  assert.deepEqual(documentFolders(), []);
  assert.deepEqual(documentFolders({ orders: [], files: [] }), []);
});
test('saved versions and current PDFs share a type and custom uploads remain separate', () => {
  const folders = documentFolders({
    quotations: [{ id: 'a/b', reference: 'Q1' }],
    files: [
      {
        id: 1,
        typeCode: 'quotation',
        typeName: 'Quotation',
        origin: 'generated',
        filename: 'saved.pdf',
      },
      {
        id: 2,
        typeCode: 'contract',
        typeName: 'Contract',
        origin: 'upload',
        filename: 'signed.pdf',
      },
    ],
  });
  assert.equal(folders.length, 2);
  assert.equal(folders[0].items[0].kind, 'Upload');
  assert.equal(folders[1].items[0].kind, 'Saved PDF');
  assert.equal(folders[1].items[1].pdfPath, '/quotation/a%2Fb/pdf');
});
test('mirrored URLs appear once and invalid links are skipped', () => {
  const invoiceLink = 'https://example.org/file.pdf';
  const folders = documentFolders({
    orders: [{ id: 1, invoiceLink }],
    dispatches: [{ id: 2, invoiceLink, deliveryProofLink: 'javascript:alert(1)' }],
  });
  assert.equal(folders.flatMap((f) => f.items).filter((i) => i.href).length, 1);
  assert.equal(
    folders.find((f) => f.code === 'gate_pass').items[0].pdfPath,
    '/order/gate-passes/2/pdf',
  );
});

test('deal checklist includes missing custom types and separates current PDFs from saved files', () => {
  const types = [
    { code: 'order', name: 'Sales order', sourceGroup: 'orders' },
    { code: 'custom', name: 'Custom' },
    { code: 'credit_note', name: 'Credit note' },
  ];
  const docs = { orders: [{ id: '1' }], creditNotes: [{ id: 'note' }] };
  const rows = documentChecklist(types, docs);
  assert.deepEqual(
    rows.map((row) => row.state),
    ['PDF available', 'No file', 'Record only'],
  );
  assert.equal(rows[0].canGenerate, true);
  assert.equal(rows[0].items[0].source, '/order/1');
  docs.files = [{ id: 'f', typeCode: 'order', filename: 'saved.pdf', origin: 'generated' }];
  const [order] = documentChecklist(types, docs);
  assert.equal(order.saved, 1);
  assert.equal(order.available, 1);
  assert.equal(order.state, 'Saved');
});

const sources = [
  ['quotations', 'quotation', 'Quotation', '/quotation'],
  ['orders', 'order', 'Sales order', '/order'],
  ['dispatches', 'dispatch', 'Dispatch', '/order/dispatch'],
  ['dispatches', 'gate_pass', 'Gate pass', '/order/gate-passes'],
  ['challans', 'delivery_challan', 'Delivery challan', '/order/delivery-challans'],
  ['invoices', 'invoice', 'Tax invoice', '/invoices'],
  ['creditNotes', 'credit_note', 'Credit note'],
];
const attachments = [
  ['invoiceLink', 'invoice', 'Tax invoice'],
  ['gatePassLink', 'gate_pass', 'Gate pass'],
  ['deliveryProofLink', 'delivery_proof', 'Delivery proof'],
  ['receivingDocumentLink', 'receiving', 'Receiving document'],
  ['creditNoteLink', 'credit_note', 'Credit note'],
];

export function documentFolders(documents = {}) {
  const folders = new Map();
  const seen = new Set();
  function add(code, name, item) {
    if (seen.has(item.key)) return;
    seen.add(item.key);
    if (!folders.has(code)) folders.set(code, { code, name, items: [] });
    folders.get(code).items.push(item);
  }
  for (const file of documents.files || []) {
    add(file.typeCode, file.typeName || file.typeCode, {
      key: 'file-' + file.id,
      file,
      kind: file.origin === 'generated' ? 'Saved PDF' : 'Upload',
      date: file.createdAt,
    });
  }
  for (const [group, code, name, path] of sources) {
    for (const doc of documents[group] || []) {
      const ref = [doc.reference || doc.id, doc.dispatchNumber].filter(Boolean).join(' - ');
      if (path)
        add(code, name, {
          key: code + '-' + doc.id,
          kind: 'Current PDF',
          source: recordPaths[code] + encodeURIComponent(doc.id),
          status: doc.status,
          file: { filename: name + ' ' + ref + '.pdf' },
          pdfPath: path + '/' + encodeURIComponent(doc.id) + '/pdf',
        });
      if (code === 'gate_pass') continue;
      for (const [field, type, label] of attachments) {
        const href = doc[field];
        if (/^https?:\/\//i.test(href))
          add(type, label, {
            key: type + '-' + href,
            kind: 'Linked file',
            href,
            file: { filename: label + ' ' + ref },
          });
      }
    }
  }
  return [...folders.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const recordPaths = {
  quotation: '/quotation/',
  order: '/order/',
  invoice: '/order/invoices/',
  dispatch: '/dispatch/',
  delivery_challan: '/orders/delivery-challans/',
  gate_pass: '/orders/gate-passes/',
};

export function documentChecklist(types, documents = {}) {
  const folders = new Map(documentFolders(documents).map((f) => [f.code, f]));
  const catalog = new Map(types.map((t) => [t.code, t]));
  for (const [code, folder] of folders) if (!catalog.has(code)) catalog.set(code, folder);
  return [...catalog.values()].map(({ code, name, sourceGroup }) => {
    const items = folders.get(code)?.items || [];
    const saved = items.filter((item) => !item.pdfPath).length;
    const available = items.length - saved;
    const records = code === 'credit_note' ? documents.creditNotes || [] : [];
    return {
      code,
      name,
      items,
      saved,
      available,
      records,
      canGenerate: !!documents[sourceGroup]?.length,
      state: saved
        ? 'Saved'
        : available
          ? 'PDF available'
          : records.length
            ? 'Record only'
            : 'No file',
    };
  });
}

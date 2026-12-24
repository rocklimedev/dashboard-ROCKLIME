const { QueryTypes } = require('sequelize');

const db = () => require('../../models').sequelize;
const select = (sql, replacements, transaction) =>
  db().query(sql, { replacements, transaction, type: QueryTypes.SELECT });
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const sources = {
  quotation: {
    table: 'quotations',
    key: 'quotationId',
    customer: 'customerId',
    legacy: 'quotationId',
  },
  order: { table: 'orders', key: 'id', customer: 'createdFor', legacy: 'orderId' },
};

const quoteMatch = '(q.dealId = d.id OR (q.dealId IS NULL AND q.quotationId = d.quotationId))';
const orderMatch = `(o.dealId = d.id OR (o.dealId IS NULL AND
  (o.id = d.orderId OR ${quoteMatch})))`;
const orderQuoteJoin = 'LEFT JOIN quotations q ON q.quotationId = o.quotationId';
const dispatchJoins = `LEFT JOIN orders o ON o.id = s.orderId
  LEFT JOIN quotations q ON q.quotationId = COALESCE(s.quotationId, o.quotationId)`;
const dispatchMatch = `(${orderMatch} OR (o.id IS NULL AND ${quoteMatch}))`;

async function attachDocument(dealId, type, documentId, transaction) {
  if (!Object.hasOwn(sources, type) || typeof documentId !== 'string' || !documentId)
    throw fail('A quotation or order is required');
  if (!transaction) return db().transaction((t) => attachDocument(dealId, type, documentId, t));
  const { table, key, customer, legacy } = sources[type];
  const lock = db().getDialect() === 'sqlite' ? '' : ' FOR UPDATE';
  const [deal] = await select(
    `SELECT id, customerId FROM crm_deals WHERE id = :dealId${lock}`,
    { dealId },
    transaction,
  );
  if (!deal) throw fail('Deal not found', 404);
  const [document] = await select(
    `SELECT dealId, ${customer} AS customerId${type === 'quotation' ? ', finalAmount' : ''} FROM ${table} WHERE ${key} = :documentId${lock}`,
    { documentId },
    transaction,
  );
  if (!document) throw fail('Document not found', 404);
  if (!document.customerId || (deal.customerId && deal.customerId !== document.customerId))
    throw fail('The document must belong to the deal’s customer');
  const owners = await lookup(type, documentId, transaction);
  if (
    (document.dealId && document.dealId !== dealId) ||
    owners.some((owner) => owner.id !== dealId)
  )
    throw fail('This document is already linked to another deal', 409);

  const values = {
    dealId,
    documentId,
    customerId: document.customerId,
    amount: document.finalAmount ?? null,
  };
  await db().query(`UPDATE ${table} SET dealId = :dealId WHERE ${key} = :documentId`, {
    replacements: values,
    transaction,
  });
  const primaryQuoteAmount =
    type === 'quotation'
      ? 'amount = CASE WHEN quotationId IS NULL THEN COALESCE(:amount, amount) ELSE amount END,'
      : '';
  await db().query(
    `UPDATE crm_deals SET customerId = COALESCE(customerId, :customerId),
      ${primaryQuoteAmount} ${legacy} = COALESCE(${legacy}, :documentId), updatedAt = CURRENT_TIMESTAMP
      WHERE id = :dealId`,
    { replacements: values, transaction },
  );
}

async function lookup(type, documentId, transaction) {
  const paths = {
    quotation: ['quotations q', 'q.quotationId', quoteMatch],
    order: [`orders o ${orderQuoteJoin}`, 'o.id', orderMatch],
    dispatch: [`order_dispatches s ${dispatchJoins}`, 's.id', dispatchMatch],
    invoice: [
      `tax_invoices i JOIN orders o ON o.id = i.orderId ${orderQuoteJoin}`,
      'i.id',
      orderMatch,
    ],
  };
  if (!Object.hasOwn(paths, type)) throw fail('Unknown document type');
  const [from, key, match] = paths[type];
  return select(
    `SELECT DISTINCT d.id, d.title FROM ${from} JOIN crm_deals d ON ${match}
      WHERE ${key} = :documentId ORDER BY d.title, d.id`,
    { documentId },
    transaction,
  );
}

async function documents(dealId, allowed = {}, onlyGroup) {
  const queries = {
    files: [
      'f.id, f.typeCode, t.name AS typeName, f.sourceId, f.filename, f.mimeType, f.sizeBytes, f.origin, f.createdAt',
      'deal_document_files f JOIN document_types t ON t.code=f.typeCode',
      `f.dealId=d.id AND (f.origin='upload' OR (CASE WHEN t.sourceGroup='quotations' THEN ${allowed.quotations === false ? 0 : 1} ELSE ${allowed.orders === false ? 0 : 1} END)=1)`,
      'f.createdAt',
    ],
    creditNotes: [
      'c.id,c.orderId,c.creditNoteNumber AS reference,c.creditNoteLink',
      'order_credit_notes c JOIN orders o ON o.id=c.orderId ' + orderQuoteJoin,
      orderMatch,
      'c.createdAt',
    ],
    challans: [
      'a.dispatchId AS id,a.challanNo AS reference',
      'delivery_challans a JOIN order_dispatches s ON s.id=a.dispatchId ' + dispatchJoins,
      dispatchMatch,
      'a.createdAt',
    ],
    quotations: [
      'q.quotationId AS id, q.reference_number AS reference, q.status',
      'quotations q',
      quoteMatch,
      'q.createdAt',
    ],
    orders: [
      'o.id, o.orderNo AS reference, o.status, o.invoiceLink, o.gatePassLink, o.receivingDocumentLink',
      `orders o ${orderQuoteJoin}`,
      orderMatch,
      'o.createdAt',
    ],
    dispatches: [
      's.id, s.orderNo AS reference, s.dispatchNumber, s.status, s.invoiceLink, s.gatePassLink, s.deliveryProofLink',
      `order_dispatches s ${dispatchJoins}`,
      dispatchMatch,
      's.createdAt',
    ],
    invoices: [
      'i.id, i.orderId, i.invoiceNo AS reference, i.status',
      `tax_invoices i JOIN orders o ON o.id = i.orderId ${orderQuoteJoin}`,
      orderMatch,
      'i.createdAt',
    ],
  };
  return Object.fromEntries(
    await Promise.all(
      Object.entries(queries).map(async ([type, fields]) => {
        if (
          (onlyGroup && type !== onlyGroup) ||
          allowed[type] === false ||
          (['creditNotes', 'challans'].includes(type) && allowed.orders === false)
        )
          return [type, []];
        const [columns, from, match, date] = fields;
        const rows = await select(
          `SELECT ${columns} FROM ${from} JOIN crm_deals d ON ${match}
       WHERE d.id = :dealId ORDER BY ${date} DESC`,
          { dealId },
        );
        return [type, rows];
      }),
    ),
  );
}

async function validateQuotationCustomer(id, currentCustomerId, nextCustomerId, transaction) {
  if (
    nextCustomerId &&
    nextCustomerId !== currentCustomerId &&
    (await lookup('quotation', id, transaction)).length
  )
    throw fail('The customer of a quotation linked to a deal cannot be changed');
}

module.exports = {
  attachDocument,
  documents,
  lookup,
  orderMatch,
  orderQuoteJoin,
  validateQuotationCustomer,
};

import test from 'node:test';
import assert from 'node:assert/strict';
import { orderDocumentCards } from './orderDocumentCards.js';

const order = { id: 'a' };
const invoices = { currentData: { invoices: [] } };
const passes = { currentData: { data: [] } };

test('only missing documents allow uploads, independently', () => {
  const { invoice, gatePass } = orderDocumentCards(
    order,
    {
      currentData: { invoices: [{ id: 'i', status: 'ISSUED', invoiceNo: 'INV1' }] },
    },
    passes,
  );
  assert.equal(invoice.missing, false);
  assert.equal(invoice.records[0].path, '/order/invoices/i');
  assert.equal(gatePass.missing, true);
});

test('manual and dispatch passes link to the right order', () => {
  const cards = orderDocumentCards(order, invoices, {
    currentData: {
      data: [
        { id: 'm', orderId: 'a', source: 'manual' },
        { id: 'd', orderId: 'a', source: 'dispatch' },
        { id: 'other', orderId: 'b', source: 'dispatch' },
      ],
    },
  });
  assert.equal(cards.invoice.missing, true);
  assert.equal(cards.gatePass.missing, false);
  assert.deepEqual(
    cards.gatePass.records.map((r) => r.path),
    ['/orders/gate-passes/manual-m', '/orders/gate-passes/d'],
  );
});

test('uploaded files remain available without generated documents', () => {
  const cards = orderDocumentCards(
    { ...order, invoiceLink: 'invoice.pdf', gatePassLink: 'pass.pdf' },
    invoices,
    passes,
  );
  assert.equal(cards.invoice.missing, false);
  assert.equal(cards.gatePass.missing, false);
  assert.equal(cards.gatePass.url, 'pass.pdf');
});

test('cancelled invoices and removed passes do not block replacement', () => {
  const cards = orderDocumentCards(
    { ...order, invoiceLink: '/api/public/inv/i.pdf', gatePassLink: '/api/public/gp/d.pdf' },
    { currentData: { invoices: [{ status: 'CANCELLED' }] } },
    passes,
  );
  assert.equal(cards.invoice.missing, true);
  assert.equal(cards.gatePass.missing, true);
});

test('pending or failed checks never offer uploads', () => {
  for (const state of [{ isFetching: true }, { isError: true }]) {
    const cards = orderDocumentCards(order, { ...invoices, ...state }, { ...passes, ...state });
    assert.equal(cards.invoice.missing, false);
    assert.equal(cards.gatePass.missing, false);
  }
});

const { Op } = require('sequelize');
const uuid = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i;
const readable = (value) =>
  value != null && !uuid.test(String(value)) ? String(value).trim() : '';
const words = (value) =>
  readable(value)
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const link = (path, id) => '/' + path + '/' + encodeURIComponent(id);
async function lookup(model, ids, field = 'id') {
  const values = [...new Set(ids.filter(Boolean))];
  if (!model || !values.length) return new Map();
  const rows = await model.findAll({ where: { [field]: { [Op.in]: values } }, raw: true });
  return new Map(rows.map((row) => [String(row[field]), row]));
}
const labels = {
  InventoryHistory: 'Inventory history',
  StockCountLine: 'Stock count',
  StockLedger: 'Stock movement',
  StockBalance: 'Stock balance',
  StockReservation: 'Reservation',
  GoodsReceiptItem: 'Goods receipt',
  Product: 'Product variant',
  OrderCreditNoteItem: 'Credit note',
  OrderDispatch: 'Dispatch',
};
async function operationalReferences(deps, productId, groups) {
  const rows = {};
  await Promise.all(
    Object.keys(labels).map(async (type) => {
      const ids = (groups.get(type) || []).map((r) => r.id);
      rows[type] = [
        ...(await lookup(deps[type], ids, type === 'Product' ? 'productId' : 'id')).values(),
      ];
    }),
  );
  const [counts, receipts, credits, orders, historyCounts] = await Promise.all([
    lookup(
      deps.StockCount,
      rows.StockCountLine.map((r) => r.countId),
    ),
    lookup(
      deps.GoodsReceipt,
      rows.GoodsReceiptItem.map((r) => r.grnId),
    ),
    lookup(
      deps.OrderCreditNote,
      rows.OrderCreditNoteItem.map((r) => r.creditNoteId),
    ),
    lookup(
      deps.Order,
      rows.InventoryHistory.map((r) => r.orderNo),
      'orderNo',
    ),
    lookup(
      deps.StockCount,
      rows.InventoryHistory.map((r) => r.orderNo).filter((no) => /^CNT/i.test(no)),
      'countNo',
    ),
  ]);
  const warehouses = await lookup(
    deps.Warehouse,
    [...Object.values(rows).flat(), ...counts.values(), ...receipts.values()].map(
      (r) => r.warehouseId,
    ),
  );
  const inventory = link('product', productId) + '/inventory';
  const result = [];
  for (const [type, entries] of Object.entries(rows))
    for (const r of entries) {
      const id = r.id || r.productId;
      const row = {
        type,
        typeLabel: labels[type],
        key: type + ':' + id,
        id,
        lines: [],
        date: r.createdAt,
        status: r.status,
        quantity: r.quantity,
        href: inventory,
      };
      let warehouseId = r.warehouseId;
      switch (type) {
        case 'InventoryHistory': {
          const action = words(r.action);
          const order = orders.get(r.orderNo);
          row.number = [action, readable(r.orderNo)].filter(Boolean).join(' · ');
          if (order) row.href = link('order', order.id);
          else if (historyCounts.has(r.orderNo))
            row.href = link('inventory/counts', historyCounts.get(r.orderNo).id);
          row.quantity = r.change > 0 ? '+' + r.change : r.change;
          row.detail = 'Balance after change: ' + r.quantityAfter;
          break;
        }
        case 'StockCountLine': {
          const count = counts.get(r.countId);
          if (!count) continue;
          row.number = count.countNo;
          row.href = link('inventory/counts', count.id);
          row.date = count.approvedAt || count.createdAt || r.createdAt;
          row.status = count.status;
          row.quantity = r.countedQty;
          row.detail = 'System: ' + r.systemQty + ' · Counted: ' + (r.countedQty ?? 'Pending');
          warehouseId = count.warehouseId;
          break;
        }
        case 'StockBalance':
          row.number = 'Stock on hand';
          row.date = r.updatedAt || r.createdAt;
          row.quantity = r.onHand;
          row.detail = 'Reserved: ' + r.reserved + ' · Incoming: ' + r.incoming;
          break;
        case 'StockLedger': {
          row.number = [words(r.movement), readable(r.refNo)].filter(Boolean).join(' · ');
          const path = {
            ORDER: 'order',
            PO: 'po',
            COUNT: 'inventory/counts',
            DISPATCH: 'dispatch',
          }[r.refType];
          if (path && r.refId) row.href = link(path, r.refId);
          const changes = [
            ['On hand', r.onHandChange],
            ['Reserved', r.reservedChange],
            ['Incoming', r.incomingChange],
            ['Damaged', r.damagedChange],
          ].filter(([, n]) => Number(n));
          row.detail = changes.map(([k, n]) => k + ': ' + (n > 0 ? '+' : '') + n).join(' · ');
          row.quantity = changes.length === 1 ? changes[0][1] : r.onHandChange;
          break;
        }
        case 'StockReservation':
          row.number = r.orderNo;
          if (r.orderId) row.href = link('order', r.orderId);
          break;
        case 'Product':
          row.number = [readable(r.product_code), readable(r.name)].filter(Boolean).join(' · ');
          row.href = link('product', r.productId);
          break;
        case 'GoodsReceiptItem': {
          const receipt = receipts.get(r.grnId);
          if (!receipt) continue;
          row.number = receipt.grnNo;
          row.detail = readable(receipt.poNumber);
          row.date = receipt.receivedAt || receipt.createdAt;
          if (receipt.poId) row.href = link('po', receipt.poId);
          warehouseId = receipt.warehouseId;
          break;
        }
        case 'OrderCreditNoteItem': {
          const credit = credits.get(r.creditNoteId);
          if (!credit) continue;
          row.number = readable(credit.creditNoteNumber) || credit.orderNo;
          row.date = credit.creditNoteDate;
          row.href = link('order', credit.orderId);
          break;
        }
        case 'OrderDispatch':
          row.number = [
            readable(r.orderNo) || readable(r.quotationRef),
            'Dispatch #' + r.dispatchNumber,
          ]
            .filter(Boolean)
            .join(' · ');
          row.date = r.dispatchDate || r.createdAt;
          row.href = link('dispatch', r.id);
          if (Array.isArray(r.items)) {
            const lines = r.items.filter((item) => (item.productId || item.id) === productId);
            if (lines.length)
              row.quantity = lines.reduce((n, item) => n + Number(item.quantity || 0), 0);
          }
          break;
      }
      row.party = readable(warehouses.get(warehouseId)?.name);
      row.number = readable(row.number);
      if (row.number) result.push(row);
    }
  return result;
}
module.exports = { operationalReferences, readable };

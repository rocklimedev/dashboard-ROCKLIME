// ---------------------------------------------------------------------------
// Per-app analytics. Each app in the frontend registry gets one dashboard:
// a set of KPI cards (value + change against the previous period of the same
// length) and charts (daily series, breakdowns, ranked lists).
//
// Response contract (also consumed by the frontend AppDashboard):
//   {
//     app, generatedAt,
//     period: { from, to, previousFrom, previousTo, days },
//     kpis:   [{ id, label, value, format, change, hint }],
//     charts: [{ id, title, kind: 'daily' | 'breakdown' | 'list', format,
//                series: [{ label, value, meta? }] }]
//   }
// format: 'number' | 'currency' | 'percent'. change: % vs previous period or null.
// ---------------------------------------------------------------------------
const { QueryTypes, Op } = require('sequelize');

const DAY = 864e5;
const MAX_DAYS = 92;
const IN_PROGRESS = ['PREPARING', 'CHECKING', 'INVOICE', 'PARTIALLY_DISPATCHED', 'ONHOLD'];
const NOT_LIVE_ORDER = ['DRAFT', 'CANCELED'];
const OPEN_QUOTE = ['DRAFT', 'SENT', 'NEGOTIATION'];
const OPEN_DEAL = ['capture', 'qual', 'visit', 'quote', 'nego'];
const DEAL_STAGE_LABEL = {
  capture: 'New enquiry',
  qual: 'Qualified',
  visit: 'Visit',
  quote: 'Quoted',
  nego: 'Negotiation',
  won: 'Won',
  lost: 'Lost',
  nurture: 'Nurture',
};

const m = () => require('../../models');
const q = (sql, replacements = {}) =>
  m().sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

const num = (v) => Number(v || 0);
const round1 = (v) => Math.round(v * 10) / 10;
const change = (now, before) => (before > 0 ? round1(((now - before) / before) * 100) : null);
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

function resolvePeriod(query = {}) {
  const parse = (v) => {
    const d = v ? new Date(v) : null;
    return d && !Number.isNaN(d.getTime()) ? d : null;
  };
  const to = parse(query.to) || new Date();
  let from = parse(query.from) || new Date(to.getTime() - 29 * DAY);
  if (from > to) from = new Date(to.getTime() - 29 * DAY);
  if (to - from > MAX_DAYS * DAY) from = new Date(to.getTime() - MAX_DAYS * DAY);
  const span = to.getTime() - from.getTime();
  const previousTo = new Date(from.getTime() - 1);
  const previousFrom = new Date(previousTo.getTime() - span);
  return {
    from,
    to,
    previousFrom,
    previousTo,
    days: Math.max(1, Math.round(span / DAY)),
    cur: { from, to },
    prev: { from: previousFrom, to: previousTo },
  };
}

/** One row per calendar day in the period, zero-filled. rows: [{ day, value }] */
function dailySeries(rows, period) {
  const keyOf = (day) => (day instanceof Date ? dayKey(day) : String(day).slice(0, 10));
  const byDay = Object.fromEntries(rows.map((r) => [keyOf(r.day), num(r.value)]));
  const out = [];
  const start = new Date(period.from);
  start.setUTCHours(0, 0, 0, 0);
  for (let t = start.getTime(); t <= period.to.getTime(); t += DAY) {
    const key = dayKey(new Date(t));
    out.push({ label: key.slice(5), value: byDay[key] || 0 });
  }
  return out;
}

/** Totals of a table over the current and previous period. */
async function periodTotals(sql, period, extra = {}) {
  const [[cur], [prev]] = await Promise.all([
    q(sql, { ...period.cur, ...extra }),
    q(sql, { ...period.prev, ...extra }),
  ]);
  return { value: num(cur?.value), count: num(cur?.count), before: num(prev?.value), beforeCount: num(prev?.count) };
}

// ---------------------------------------------------------------- shared data

const ORDER_TOTAL_SQL = `
  SELECT COUNT(*) AS count, COALESCE(SUM(finalAmount), 0) AS value
  FROM orders
  WHERE status NOT IN (:notLive) AND createdAt BETWEEN :from AND :to`;

const PAYMENTS_SQL = `
  SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS value
  FROM order_payments
  WHERE status = 'RECEIVED' AND receivedAt BETWEEN :from AND :to`;

const QUOTE_TOTAL_SQL = `
  SELECT COUNT(*) AS count, COALESCE(SUM(finalAmount), 0) AS value
  FROM quotations WHERE createdAt BETWEEN :from AND :to`;

async function topCustomers(period, limit = 8) {
  const { Order, Customer } = m();
  const rows = await Order.findAll({
    attributes: ['createdFor', [m().sequelize.fn('SUM', m().sequelize.col('finalAmount')), 'value']],
    where: {
      createdAt: { [Op.between]: [period.from, period.to] },
      status: { [Op.notIn]: NOT_LIVE_ORDER },
    },
    group: ['createdFor'],
    raw: true,
  });
  const ranked = rows
    .map((r) => ({ id: r.createdFor, value: num(r.value) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
  const names = ranked.length
    ? await Customer.findAll({
        attributes: ['customerId', 'name'],
        where: { customerId: ranked.map((r) => r.id) },
        raw: true,
      })
    : [];
  const nameOf = Object.fromEntries(names.map((n) => [n.customerId, n.name]));
  return ranked.map((r) => ({ label: nameOf[r.id] || 'Unknown customer', value: r.value }));
}

const orderValueDaily = (period) =>
  q(
    `SELECT DATE(createdAt) AS day, COALESCE(SUM(finalAmount), 0) AS value
     FROM orders WHERE status NOT IN (:notLive) AND createdAt BETWEEN :from AND :to
     GROUP BY day`,
    { notLive: NOT_LIVE_ORDER, ...period.cur },
  );

// ---------------------------------------------------------------- app builders

async function crmDashboard(period) {
  const [open, won, lost, overdue, stages, daily] = await Promise.all([
    q(`SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS value FROM crm_deals WHERE stage IN (:open)`, {
      open: OPEN_DEAL,
    }),
    periodTotals(
      `SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS value FROM crm_deals
       WHERE stage = 'won' AND closedAt BETWEEN :from AND :to`,
      period,
    ),
    periodTotals(
      `SELECT COUNT(*) AS count, 0 AS value FROM crm_deals
       WHERE stage = 'lost' AND closedAt BETWEEN :from AND :to`,
      period,
    ),
    q(`SELECT COUNT(*) AS count FROM crm_tasks WHERE done = 0 AND dueDate < NOW()`),
    q(
      `SELECT stage, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS value
       FROM crm_deals WHERE stage IN (:open) GROUP BY stage`,
      { open: OPEN_DEAL },
    ),
    q(
      `SELECT DATE(createdAt) AS day, COUNT(*) AS value FROM crm_deals
       WHERE createdAt BETWEEN :from AND :to GROUP BY day`,
      period.cur,
    ),
  ]);
  const closed = won.count + lost.count;
  const order = OPEN_DEAL;
  return {
    kpis: [
      {
        id: 'open-deals',
        label: 'Open deals',
        value: num(open[0]?.count),
        format: 'number',
        change: null,
        hint: `Worth ${num(open[0]?.value).toLocaleString('en-IN')} in the pipeline`,
      },
      {
        id: 'pipeline-value',
        label: 'Pipeline value',
        value: num(open[0]?.value),
        format: 'currency',
        change: null,
      },
      { id: 'won', label: 'Won in period', value: won.value, format: 'currency', change: change(won.value, won.before), hint: `${won.count} deals` },
      {
        id: 'win-rate',
        label: 'Win rate',
        value: closed ? round1((won.count / closed) * 100) : 0,
        format: 'percent',
        change: null,
        hint: `${won.count} won of ${closed} closed`,
      },
      { id: 'overdue-tasks', label: 'Overdue follow-ups', value: num(overdue[0]?.count), format: 'number', change: null },
    ],
    charts: [
      {
        id: 'deals-by-stage',
        title: 'Open deals by stage',
        kind: 'breakdown',
        format: 'number',
        series: order.map((id) => {
          const row = stages.find((s) => s.stage === id);
          return { label: DEAL_STAGE_LABEL[id], value: num(row?.count), meta: num(row?.value) };
        }),
      },
      {
        id: 'new-deals-daily',
        title: 'New deals per day',
        kind: 'daily',
        format: 'number',
        series: dailySeries(daily, period),
      },
    ],
  };
}

async function quotationsDashboard(period) {
  const [created, won, open, followUps, statuses, daily] = await Promise.all([
    periodTotals(QUOTE_TOTAL_SQL, period),
    periodTotals(
      `SELECT COUNT(*) AS count, 0 AS value FROM quotations
       WHERE status = 'WON' AND statusChangedAt BETWEEN :from AND :to`,
      period,
    ),
    q(`SELECT COUNT(*) AS count, COALESCE(SUM(finalAmount), 0) AS value FROM quotations WHERE status IN (:open)`, {
      open: OPEN_QUOTE,
    }),
    q(
      `SELECT COUNT(*) AS count FROM quotations
       WHERE status IN (:open) AND nextFollowUp IS NOT NULL AND nextFollowUp <= CURDATE()`,
      { open: OPEN_QUOTE },
    ),
    q(
      `SELECT status, COUNT(*) AS count FROM quotations
       WHERE createdAt BETWEEN :from AND :to GROUP BY status`,
      period.cur,
    ),
    q(
      `SELECT DATE(createdAt) AS day, COUNT(*) AS value FROM quotations
       WHERE createdAt BETWEEN :from AND :to GROUP BY day`,
      period.cur,
    ),
  ]);
  const statusOrder = ['DRAFT', 'SENT', 'NEGOTIATION', 'WON', 'LOST', 'EXPIRED'];
  return {
    kpis: [
      { id: 'created', label: 'Quotations created', value: created.count, format: 'number', change: change(created.count, created.beforeCount), hint: `Worth ${created.value.toLocaleString('en-IN')}` },
      { id: 'created-value', label: 'Quoted value', value: created.value, format: 'currency', change: change(created.value, created.before) },
      { id: 'won', label: 'Won in period', value: won.count, format: 'number', change: change(won.count, won.beforeCount) },
      {
        id: 'conversion',
        label: 'Conversion',
        value: created.count ? round1((won.count / created.count) * 100) : 0,
        format: 'percent',
        change: null,
        hint: 'Won in period as a share of quotations created',
      },
      { id: 'open', label: 'Open quotations', value: num(open[0]?.count), format: 'number', change: null, hint: `Worth ${num(open[0]?.value).toLocaleString('en-IN')}` },
      { id: 'followups-due', label: 'Follow-ups due', value: num(followUps[0]?.count), format: 'number', change: null },
    ],
    charts: [
      {
        id: 'quotes-by-status',
        title: 'Quotations by status',
        kind: 'breakdown',
        format: 'number',
        series: statusOrder.map((s) => ({
          label: s.charAt(0) + s.slice(1).toLowerCase(),
          value: num(statuses.find((r) => r.status === s)?.count),
        })),
      },
      { id: 'quotes-daily', title: 'Quotations per day', kind: 'daily', format: 'number', series: dailySeries(daily, period) },
    ],
  };
}

async function ordersDashboard(period) {
  const [orders, payments, delivered, inProgress, statuses, daily, customers] = await Promise.all([
    periodTotals(ORDER_TOTAL_SQL, period, { notLive: NOT_LIVE_ORDER }),
    periodTotals(PAYMENTS_SQL, period),
    q(
      `SELECT COUNT(*) AS count FROM orders
       WHERE status IN ('DELIVERED', 'CLOSED') AND updatedAt BETWEEN :from AND :to`,
      period.cur,
    ),
    q(`SELECT COUNT(*) AS count FROM orders WHERE status IN (:inProgress)`, { inProgress: IN_PROGRESS }),
    q(
      `SELECT status, COUNT(*) AS count FROM orders WHERE status IN (:inProgress) GROUP BY status`,
      { inProgress: IN_PROGRESS },
    ),
    orderValueDaily(period),
    topCustomers(period),
  ]);
  return {
    kpis: [
      { id: 'orders', label: 'Orders placed', value: orders.count, format: 'number', change: change(orders.count, orders.beforeCount) },
      { id: 'order-value', label: 'Order value', value: orders.value, format: 'currency', change: change(orders.value, orders.before) },
      { id: 'payments', label: 'Payments received', value: payments.value, format: 'currency', change: change(payments.value, payments.before), hint: `${payments.count} receipts` },
      { id: 'in-progress', label: 'In progress now', value: num(inProgress[0]?.count), format: 'number', change: null, hint: 'Confirmed and not yet fully dispatched' },
      { id: 'delivered', label: 'Delivered in period', value: num(delivered[0]?.count), format: 'number', change: null },
    ],
    charts: [
      {
        id: 'in-progress-by-status',
        title: 'In progress by status',
        kind: 'breakdown',
        format: 'number',
        series: IN_PROGRESS.map((s) => ({
          label: s.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()),
          value: num(statuses.find((r) => r.status === s)?.count),
        })),
      },
      { id: 'order-value-daily', title: 'Order value per day', kind: 'daily', format: 'currency', series: dailySeries(daily.map((r) => ({ day: r.day, value: r.value })), period) },
      { id: 'top-customers', title: 'Top customers by order value', kind: 'list', format: 'currency', series: customers },
    ],
  };
}

async function catalogueDashboard() {
  const LOW = 'quantity <= COALESCE(NULLIF(alert_quantity, 0), 10)';
  const [counts, statuses, lowItems] = await Promise.all([
    q(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
              SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END) AS outOfStock,
              SUM(CASE WHEN ${LOW} THEN 1 ELSE 0 END) AS lowStock
       FROM products`,
    ),
    q(`SELECT status, COUNT(*) AS count FROM products GROUP BY status`),
    q(
      `SELECT name, product_code, quantity, alert_quantity FROM products
       WHERE ${LOW} ORDER BY quantity ASC LIMIT 8`,
    ),
  ]);
  const c = counts[0] || {};
  return {
    kpis: [
      { id: 'products', label: 'Products', value: num(c.total), format: 'number', change: null, hint: `${num(c.active)} active` },
      { id: 'active', label: 'Active products', value: num(c.active), format: 'number', change: null },
      { id: 'low-stock', label: 'Low stock', value: num(c.lowStock), format: 'number', change: null, hint: 'At or below the alert quantity' },
      { id: 'out-of-stock', label: 'Out of stock', value: num(c.outOfStock), format: 'number', change: null },
    ],
    charts: [
      {
        id: 'products-by-status',
        title: 'Products by status',
        kind: 'breakdown',
        format: 'number',
        series: statuses.map((r) => ({ label: r.status.replace(/_/g, ' '), value: num(r.count) })),
      },
      {
        id: 'low-stock-items',
        title: 'Lowest stock',
        kind: 'list',
        format: 'number',
        series: lowItems.map((p) => ({
          label: p.name,
          value: num(p.quantity),
          meta: p.product_code ? `${p.product_code} · alert at ${num(p.alert_quantity) || 10}` : `alert at ${num(p.alert_quantity) || 10}`,
        })),
      },
    ],
  };
}

async function reportsDashboard(period) {
  const [orders, quotes, payments, outstanding, daily, customers] = await Promise.all([
    periodTotals(ORDER_TOTAL_SQL, period, { notLive: NOT_LIVE_ORDER }),
    periodTotals(QUOTE_TOTAL_SQL, period),
    periodTotals(PAYMENTS_SQL, period),
    q(
      `SELECT
         (SELECT COALESCE(SUM(finalAmount), 0) FROM orders WHERE status NOT IN (:notLive)) -
         (SELECT COALESCE(SUM(amount), 0) FROM order_payments WHERE status = 'RECEIVED') AS value`,
      { notLive: NOT_LIVE_ORDER },
    ),
    orderValueDaily(period),
    topCustomers(period),
  ]);
  return {
    kpis: [
      { id: 'sales', label: 'Sales', value: orders.value, format: 'currency', change: change(orders.value, orders.before), hint: `${orders.count} orders` },
      { id: 'quoted', label: 'Quoted', value: quotes.value, format: 'currency', change: change(quotes.value, quotes.before), hint: `${quotes.count} quotations` },
      { id: 'collected', label: 'Collected', value: payments.value, format: 'currency', change: change(payments.value, payments.before) },
      {
        id: 'outstanding',
        label: 'Outstanding',
        value: Math.max(0, num(outstanding[0]?.value)),
        format: 'currency',
        change: null,
        hint: 'Order value less payments received, all time',
      },
    ],
    charts: [
      { id: 'sales-daily', title: 'Sales per day', kind: 'daily', format: 'currency', series: dailySeries(daily.map((r) => ({ day: r.day, value: r.value })), period) },
      { id: 'top-customers', title: 'Top customers', kind: 'list', format: 'currency', series: customers },
    ],
  };
}

async function settingsDashboard(period) {
  const [users, events, critical, byContext, daily] = await Promise.all([
    q(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
              SUM(CASE WHEN status <> 'active' THEN 1 ELSE 0 END) AS inactive
       FROM users`,
    ),
    periodTotals(
      `SELECT COUNT(*) AS count, 0 AS value FROM activity_logs WHERE createdAt BETWEEN :from AND :to`,
      period,
    ),
    q(
      `SELECT COUNT(*) AS count FROM activity_logs
       WHERE severity IN ('error', 'critical') AND createdAt BETWEEN :from AND :to`,
      period.cur,
    ),
    q(
      `SELECT contextTag AS label, COUNT(*) AS value FROM activity_logs
       WHERE createdAt BETWEEN :from AND :to GROUP BY contextTag ORDER BY value DESC LIMIT 8`,
      period.cur,
    ),
    q(
      `SELECT DATE(createdAt) AS day, COUNT(*) AS value FROM activity_logs
       WHERE createdAt BETWEEN :from AND :to GROUP BY day`,
      period.cur,
    ),
  ]);
  const u = users[0] || {};
  return {
    kpis: [
      { id: 'active-users', label: 'Active users', value: num(u.active), format: 'number', change: null, hint: `${num(u.total)} accounts` },
      { id: 'inactive-users', label: 'Inactive or restricted', value: num(u.inactive), format: 'number', change: null },
      { id: 'events', label: 'Activity events', value: events.count, format: 'number', change: change(events.count, events.beforeCount) },
      { id: 'errors', label: 'Errors and critical events', value: num(critical[0]?.count), format: 'number', change: null },
    ],
    charts: [
      {
        id: 'activity-by-area',
        title: 'Activity by area',
        kind: 'breakdown',
        format: 'number',
        series: byContext.map((r) => ({ label: String(r.label || 'Other').replace(/_/g, ' ').toLowerCase(), value: num(r.value) })),
      },
      { id: 'activity-daily', title: 'Activity per day', kind: 'daily', format: 'number', series: dailySeries(daily, period) },
    ],
  };
}

const BUILDERS = {
  crm: crmDashboard,
  quotations: quotationsDashboard,
  orders: ordersDashboard,
  catalogue: catalogueDashboard,
  reports: reportsDashboard,
  settings: settingsDashboard,
};

/** Dashboard payload for one app. Throws for an unknown key. */
async function buildAppDashboard(appKey, query) {
  const build = BUILDERS[appKey];
  if (!build) throw Object.assign(new Error('Unknown app.'), { status: 404 });
  const period = resolvePeriod(query);
  const body = appKey === 'catalogue' ? await build() : await build(period);
  return {
    app: appKey,
    generatedAt: new Date().toISOString(),
    period: {
      from: period.from,
      to: period.to,
      previousFrom: period.previousFrom,
      previousTo: period.previousTo,
      days: period.days,
    },
    ...body,
  };
}

module.exports = { buildAppDashboard, resolvePeriod, dailySeries, change, DAY };

import './OrderProgress.styles.css';
import { Alert, Space, Steps, Tag } from 'antd';

// The order's road from confirmation to closing. Dispatched/Delivered are
// reached through real dispatches; the stepper only explains, it does not move.
const STEPS = [
  { key: 'PREPARING', title: 'Confirmed', statuses: ['PREPARING'] },
  { key: 'CHECKING', title: 'Checked', statuses: ['CHECKING'] },
  { key: 'INVOICE', title: 'Invoiced', statuses: ['INVOICE'] },
  { key: 'DISPATCHED', title: 'Dispatched', statuses: ['PARTIALLY_DISPATCHED', 'DISPATCHED'] },
  { key: 'DELIVERED', title: 'Delivered', statuses: ['PARTIALLY_DELIVERED', 'DELIVERED'] },
  { key: 'CLOSED', title: 'Closed', statuses: ['CLOSED'] },
];

const indexOf = (status) => STEPS.findIndex((s) => s.statuses.includes(status));

/**
 * What still stands between the order and its next step, in plain words.
 * Mirrors the server's rules for closing (all dispatched + invoice, gate pass,
 * receiving document).
 */
function nextNeeds(order, { remainingQty, due }) {
  const s = order.status;
  const out = [];
  if (s === 'DRAFT') return ['Confirm the order (set it to Preparing) to reserve stock.'];
  if (['PREPARING', 'CHECKING', 'INVOICE'].includes(s) && remainingQty > 0)
    out.push(`${remainingQty} item(s) still to dispatch.`);
  if (['PARTIALLY_DISPATCHED', 'PARTIALLY_DELIVERED'].includes(s) && remainingQty > 0)
    out.push(`${remainingQty} item(s) still to dispatch.`);
  if (['DISPATCHED', 'PARTIALLY_DELIVERED'].includes(s))
    out.push('Mark each dispatch delivered once the customer receives it.');
  if (!['CLOSED', 'CANCELED'].includes(s)) {
    if (!order.invoiceLink) out.push('Invoice not uploaded.');
    if (
      !order.gatePassLink &&
      ['DISPATCHED', 'PARTIALLY_DISPATCHED', 'DELIVERED', 'PARTIALLY_DELIVERED'].includes(s)
    )
      out.push('Gate pass not uploaded.');
    if (!order.receivingDocumentLink && ['DELIVERED', 'PARTIALLY_DELIVERED'].includes(s))
      out.push('Receiving document not uploaded (needed to close).');
  }
  if (due > 0.5 && !['DRAFT', 'CANCELED'].includes(s))
    out.push(`₹${Math.round(due).toLocaleString('en-IN')} still to be collected.`);
  return out;
}

export function getOrderDispatchProgress(lines, dispatches) {
  const ordered = lines.reduce((total, line) => total + (Number(line.quantity) || 0), 0);
  const shipped = dispatches
    .filter((dispatch) => dispatch.status !== 'RETURNED')
    .reduce(
      (total, dispatch) =>
        total + (dispatch.items || []).reduce((qty, item) => qty + (Number(item.quantity) || 0), 0),
      0,
    );
  return {
    ordered,
    shipped: Math.min(shipped, ordered),
    remainingQty: Math.max(ordered - shipped, 0),
  };
}

export function OrderNextSteps({ order, remainingQty, due }) {
  const s = order.status;
  if (['CANCELED', 'RETURNED', 'ONHOLD'].includes(s)) {
    return (
      <Alert
        className="fv2-orderprogress-ce29adacf1"

        type={s === 'ONHOLD' ? 'warning' : 'error'}
        showIcon
        message={
          s === 'ONHOLD'
            ? 'On hold — stock stays reserved for 7 days, then it is released.'
            : s === 'CANCELED'
              ? 'Cancelled — reserved stock has been released.'
              : 'Returned — see credit notes under Invoice & dispatch.'
        }
      />
    );
  }
  const needs = nextNeeds(order, { remainingQty, due });
  if (!needs.length) return null;
  return (
    <Alert
      type="info"
      showIcon
      message="Before the next step"
      description={
        <Space wrap>
          {needs.map((need) => (
            <Tag key={need}>{need}</Tag>
          ))}
        </Space>
      }
    />
  );
}

export default function OrderProgress({ order, ordered, shipped }) {
  const s = order.status;
  if (['CANCELED', 'RETURNED', 'ONHOLD'].includes(s)) return null;
  const current = s === 'DRAFT' ? -1 : indexOf(s);
  const partial = ['PARTIALLY_DISPATCHED', 'PARTIALLY_DELIVERED'].includes(s);

  return (
    <div className="fv2-orderprogress-3019255e0e">
      <Steps
        size="small"
        current={Math.max(current, 0)}
        status={
          s === 'DRAFT' ? 'wait' : partial ? 'process' : s === 'CLOSED' ? 'finish' : 'process'
        }
        items={STEPS.map((st, i) => ({
          title: st.title,
          description:
            i === 3 && ordered
              ? `${shipped} of ${ordered}`
              : i === current && partial
                ? 'part'
                : undefined,
        }))}
        responsive
      />
    </div>
  );
}

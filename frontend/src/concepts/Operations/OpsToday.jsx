import { useNavigate } from 'react-router-dom';
import { Button, Skeleton } from 'antd';
import {
  CarOutlined,
  CheckCircleFilled,
  EditOutlined,
  ExclamationCircleOutlined,
  FieldTimeOutlined,
  InboxOutlined,
  ProfileOutlined,
  ReloadOutlined,
  ToolOutlined,
  WarningOutlined,
} from '../../components/Common/AppIcons.js';
import dayjs from 'dayjs';
import { useGetOpsBoardQuery } from '../../api/stockApi';
import useCan from '../../utils/useCan';
import { MOVEMENT_LABELS, signed } from '../../components/Stock/stockLabels';
import InventoryShell from './InventoryShell';
import './inventory.css';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Plain wording for due dates: "2 days late", "Due today", "Due 9 Dec". */
const dueText = (d) => {
  if (!d) return 'No due date';
  const n = dayjs(d).startOf('day').diff(dayjs().startOf('day'), 'day');
  if (n < 0) return `${-n} ${-n === 1 ? 'day' : 'days'} late`;
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  return `Due ${dayjs(d).format('D MMM')}`;
};

/** A large, labelled button for something that needs doing. */
function Task({ tone, icon, title, detail, cta, to }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className={`inv-task ${tone ? `inv-task--${tone}` : ''}`}
      onClick={() => navigate(to)}
    >
      <span className="inv-task__icon">{icon}</span>
      <span className="inv-task__body">
        <span className="inv-task__title">{title}</span>
        {detail && <span className="inv-task__detail">{detail}</span>}
      </span>
      <span className="inv-task__cta">{cta} →</span>
    </button>
  );
}

/** A card with a heading, a count and a "View all" link. */
function Section({ title, count, viewAllTo, onViewAll, children }) {
  return (
    <section className="inv-card">
      <div className="inv-card__head">
        <span className="inv-card__title">
          {title}
          {count != null && <span className="inv-section__count"> ({count})</span>}
        </span>
        {viewAllTo && (
          <Button type="link" size="small" onClick={() => onViewAll(viewAllTo)}>
            View all
          </Button>
        )}
      </div>
      {children}
    </section>
  );
}

function NoItems({ text }) {
  return <div className="inv-empty">{text}</div>;
}

/** Inventory home: says what to do first, then shows the detail behind it. */
export default function StockOverview() {
  const navigate = useNavigate();
  const can = useCan();
  const { data, isLoading, isError, refetch } = useGetOpsBoardQuery(undefined, {
    pollingInterval: 60000,
  });
  const c = data?.counts || {};
  const toDispatch = data?.toDispatch || [];
  const onRoad = data?.onRoad || [];
  const toReceive = data?.toReceive || [];
  const moves = data?.recentMoves || [];

  // Only tasks that need attention appear, most urgent first.
  const tasks = [
    c.late > 0 && {
      key: 'late',
      tone: 'danger',
      icon: <ExclamationCircleOutlined />,
      title: `${plural(c.late, 'order')} past due`,
      detail: 'Dispatch these first',
      cta: 'Review',
      to: '/orders/list?tab=LATE',
    },
    c.toDispatch > 0 && {
      key: 'dispatch',
      tone: 'warn',
      icon: <CarOutlined />,
      title: `${plural(c.toDispatch, 'order')} to pack and dispatch`,
      detail: `${c.readyToPack || 0} ready now · ${c.waitingForStock || 0} waiting for stock`,
      cta: 'Open orders',
      to: '/orders/list?tab=TODISPATCH',
    },
    c.toReceive > 0 && {
      key: 'receive',
      tone: null,
      icon: <InboxOutlined />,
      title: `${plural(c.toReceive, 'purchase order')} arriving`,
      detail: 'Record what has come in',
      cta: 'Receive',
      to: '/inventory/receive',
    },
    c.lowStock > 0 && {
      key: 'low',
      tone: 'warn',
      icon: <WarningOutlined />,
      title: `${plural(c.lowStock, 'item')} running low`,
      detail: 'Check before the next order',
      cta: 'View stock',
      to: '/inventory/list',
    },
    c.damagedPieces > 0 && {
      key: 'damaged',
      tone: 'warn',
      icon: <ToolOutlined />,
      title: `${plural(c.damagedPieces, 'damaged piece')} to fix or write off`,
      detail: `${c.damagedProducts || 0} products affected`,
      cta: 'Review',
      to: '/inventory/list?filter=damaged',
    },
    c.openCounts > 0 && {
      key: 'counts',
      tone: null,
      icon: <ProfileOutlined />,
      title: `${plural(c.openCounts, 'stock count')} in progress`,
      detail: 'Finish and approve to update stock',
      cta: 'Continue',
      to: '/inventory/stock-workspace',
    },
  ].filter(Boolean);

  return (
    <InventoryShell
      embedded
      title="Stock overview"
      subtitle={`${dayjs().format('dddd, D MMMM')} · what needs doing today`}
      actions={
        <>
          {can('purchase_orders', 'view') && (
            <Button icon={<InboxOutlined />} onClick={() => navigate('/inventory/receive')}>
              Receive goods
            </Button>
          )}
          <Button
            type="primary"
            icon={<EditOutlined />}
            onClick={() => navigate('/inventory/stock-workspace')}
          >
            Update stock
          </Button>
        </>
      }
    >
      {isLoading ? (
        <Skeleton active />
      ) : isError && !data ? (
        <div role="alert">
          Could not load stock overview. <Button onClick={refetch}>Retry</Button>
        </div>
      ) : (
        <>
          <section className="inv-section">
            <h2 className="inv-section__title">To do</h2>
            {tasks.length ? (
              <div className="inv-tasks">
                {tasks.map(({ key, ...task }) => (
                  <Task key={key} {...task} />
                ))}
              </div>
            ) : (
              <div className="inv-allclear">
                <CheckCircleFilled /> Nothing needs attention right now.
              </div>
            )}
          </section>

          <div className="inv-grid">
            <Section
              title="Ready to dispatch"
              count={c.toDispatch}
              viewAllTo="/orders/list?tab=TODISPATCH"
              onViewAll={navigate}
            >
              {toDispatch.length ? (
                toDispatch.slice(0, 8).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className="inv-row"
                    onClick={() => navigate(`/order/${o.id}`)}
                  >
                    <div className="inv-row__main">
                      <div className="inv-row__title">
                        #{o.orderNo} · {o.customer || 'No customer'}
                      </div>
                      <div className={`inv-row__meta ${o.late ? 'inv-row__meta--late' : ''}`}>
                        {dueText(o.dueDate)}
                        {o.priority === 'high' ? ' · High priority' : ''}
                        {o.status === 'PARTIALLY_DISPATCHED' ? ' · Part sent' : ''}
                      </div>
                    </div>
                    {o.ready ? (
                      <span className="inv-pill inv-pill--ok">Ready · {o.left} pcs</span>
                    ) : (
                      <span className="inv-pill inv-pill--warn">
                        {o.reserved} of {o.left} in stock
                      </span>
                    )}
                  </button>
                ))
              ) : (
                <NoItems text="No orders waiting to go out." />
              )}
            </Section>

            <div className="inv-stack">
              <Section
                title="Out for delivery"
                count={c.onRoad}
                viewAllTo="/orders/list?tab=TRANSIT"
                onViewAll={navigate}
              >
                {onRoad.length ? (
                  onRoad.slice(0, 6).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="inv-row"
                      onClick={() => navigate(`/order/${d.orderId}`)}
                    >
                      <div className="inv-row__main">
                        <div className="inv-row__title">
                          #{d.orderNo} · {d.customer || 'No customer'}
                        </div>
                        <div className="inv-row__meta">
                          <FieldTimeOutlined />{' '}
                          {[
                            d.vehicleNo,
                            d.driverName,
                            dayjs(d.dispatchDate || d.createdAt).format('D MMM, h:mm a'),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                      <span className="inv-pill inv-pill--info">{d.totalQuantity} pcs</span>
                    </button>
                  ))
                ) : (
                  <NoItems text="Nothing is out for delivery." />
                )}
              </Section>

              <Section
                title="Arriving from vendors"
                count={c.toReceive}
                viewAllTo="/inventory/receive"
                onViewAll={navigate}
              >
                {toReceive.length ? (
                  toReceive.slice(0, 6).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="inv-row"
                      onClick={() => navigate(`/inventory/receive?po=${p.id}`)}
                    >
                      <div className="inv-row__main">
                        <div className="inv-row__title">
                          {p.poNumber} · {p.vendor || 'No vendor'}
                        </div>
                        <div className={`inv-row__meta ${p.late ? 'inv-row__meta--late' : ''}`}>
                          {p.expectDeliveryDate
                            ? `Expected ${dayjs(p.expectDeliveryDate).format('D MMM')}${p.late ? ' (late)' : ''}`
                            : 'No delivery date given'}
                          {p.status === 'partial_delivered' ? ' · Part received' : ''}
                        </div>
                      </div>
                      <span className="inv-pill inv-pill--info">Receive</span>
                    </button>
                  ))
                ) : (
                  <NoItems text="No purchase orders on the way." />
                )}
              </Section>
            </div>
          </div>

          <section className="inv-card" style={{ marginTop: 16 }}>
            <div className="inv-card__head">
              <span className="inv-card__title">Recent stock changes</span>
              <Button
                type="link"
                size="small"
                icon={<ReloadOutlined />}
                onClick={() => navigate('/inventory/list?tab=movements')}
              >
                All movements
              </Button>
            </div>
            {moves.length ? (
              moves.slice(0, 8).map((x) => {
                const ch = x.onHandChange || x.damagedChange;
                return (
                  <div key={x.id} className="inv-feed-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>{x.product}</div>
                      <div className="inv-feed-row__detail">
                        {[
                          MOVEMENT_LABELS[x.movement] || x.movement,
                          x.reason,
                          x.user,
                          dayjs(x.createdAt).format('D MMM, h:mm a'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <span className={`inv-feed-row__delta ${ch > 0 ? 'is-up' : 'is-down'}`}>
                      {signed(ch)}
                      {x.damagedChange && !x.onHandChange ? ' damaged' : ''}
                    </span>
                  </div>
                );
              })
            ) : (
              <NoItems text="No stock changes yet." />
            )}
          </section>
        </>
      )}
    </InventoryShell>
  );
}

import showReservations from '../../components/Stock/showReservations';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Empty, Skeleton, Tag } from 'antd';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  ExclamationCircleOutlined,
  MinusCircleOutlined,
  PlusCircleOutlined,
  SwapOutlined,
} from '../../components/Common/AppIcons.js';
import { toast } from 'sonner';
import {
  useCreateStockCountMutation,
  useGetStockOverviewQuery,
  useGetProductStockQuery,
  useGetWarehousesQuery,
  useStockEntryMutation,
} from '../../api/stockApi';
import { ADJUST_REASONS, fmtQty } from '../../components/Stock/stockLabels';
import './inventory.css';

/**
 * Each action says what it does in plain words and what it is allowed to use:
 * "available" = good pieces not promised to an order, "damaged" = pieces in the damaged pile.
 * Effects mirror the server's ledger rules (see modules/stock/inventory.js).
 */
const ACTIONS = [
  {
    value: 'IN',
    group: 'Add or remove',
    label: 'Add stock',
    help: 'Found extra, opening stock, or a return without an order',
    icon: <PlusCircleOutlined />,
    cap: null,
    effect: (q, t) => ({ onHand: t.onHand + q, damaged: t.damaged }),
  },
  {
    value: 'OUT',
    group: 'Add or remove',
    label: 'Remove stock',
    help: 'Lost, given as a sample, or entered by mistake',
    icon: <MinusCircleOutlined />,
    cap: 'available',
    danger: true,
    effect: (q, t) => ({ onHand: t.onHand - q, damaged: t.damaged }),
  },
  {
    value: 'DAMAGE',
    group: 'Damage',
    label: 'Mark as damaged',
    help: 'Moves good pieces into the damaged pile',
    icon: <ExclamationCircleOutlined />,
    cap: 'available',
    effect: (q, t) => ({ onHand: t.onHand - q, damaged: t.damaged + q }),
  },
  {
    value: 'REPAIR',
    group: 'Damage',
    label: 'Back to good stock',
    help: 'A damaged piece has been repaired and can be sold',
    icon: <CheckCircleOutlined />,
    cap: 'damaged',
    effect: (q, t) => ({ onHand: t.onHand + q, damaged: t.damaged - q }),
  },
  {
    value: 'WRITE_OFF',
    group: 'Damage',
    label: 'Write off damaged',
    help: 'Throw away damaged pieces that cannot be used',
    icon: <DeleteOutlined />,
    cap: 'damaged',
    danger: true,
    effect: (q, t) => ({ onHand: t.onHand, damaged: t.damaged - q }),
  },
  {
    value: 'MOVE',
    group: 'Godowns',
    label: 'Move to another godown',
    help: 'Shifts pieces between godowns. The total stays the same',
    icon: <SwapOutlined />,
    cap: 'available',
    effect: (q, t) => ({ onHand: t.onHand - q, damaged: t.damaged }),
  },
];

const GROUPS = ['Add or remove', 'Damage', 'Godowns'];

function useDebounced(value, ms = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

const StepHead = ({ n, label, hint, done }) => (
  <div className="inv-step__head">
    <span className="inv-step__num">{done ? <CheckCircleOutlined /> : n}</span>
    <span className="inv-step__label">{label}</span>
    {hint && <span className="inv-step__hint">{hint}</span>}
  </div>
);

/** Update stock: product, then what happened, then how many and why. One clear path. */
export default function StockEntry({ countId, warehouseId, onRecorded }) {
  const pendingEntry = useRef(null);
  const [search, setSearch] = useState('');
  const [product, setProduct] = useState(null);
  const [actionType, setActionType] = useState(null);
  const [qty, setQty] = useState(null);
  const [reason, setReason] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [toWarehouseId, setToWarehouseId] = useState(undefined);

  const debounced = useDebounced(search.trim());
  const { data: found, isFetching: searching } = useGetStockOverviewQuery(
    { search: debounced, searchBy: 'companyCode', warehouseId, limit: 12 },
    { skip: debounced.length < 2 || !!product },
  );
  const { data: whData } = useGetWarehousesQuery();
  const warehouses = whData?.data || [];
  const { currentData: detail, isFetching: loadingStock } = useGetProductStockQuery(product?.productId, {
    skip: !product,
  });
  const [openCount, { isLoading: opening }] = useCreateStockCountMutation();
  const [save, { isLoading: recording }] = useStockEntryMutation();
  const saving = opening || recording;

  const action = ACTIONS.find((a) => a.value === actionType);
  const totals = useMemo(() => {
    const t = detail?.balances?.find((balance) => balance.warehouseId === warehouseId) || {};
    return {
      onHand: Number(t.onHand) || 0,
      reserved: Number(t.reserved) || 0,
      damaged: Number(t.damaged) || 0,
      incoming: Number(t.incoming) || 0,
    };
  }, [detail, warehouseId]);
  const available = Math.max(totals.onHand - totals.reserved, 0);
  const cap = !action || !action.cap ? null : action.cap === 'damaged' ? totals.damaged : available;
  const capLabel = action?.cap === 'damaged' ? 'damaged pieces' : 'available pieces';

  const finalReason = customReason.trim() || reason;
  const quantityError =
    qty === null
      ? null
      : qty < 1
        ? 'Enter at least 1 piece.'
        : cap !== null && qty > cap
          ? `Only ${fmtQty(cap)} ${capLabel} can be used here.`
          : null;
  const moveError =
    action?.value === 'MOVE' && toWarehouseId && toWarehouseId === warehouseId
      ? 'Choose a different godown to move to.'
      : null;
  const moveNeedsTarget = action?.value === 'MOVE' && !toWarehouseId;

  const canSave =
    !!product &&
    !!action &&
    qty !== null &&
    qty >= 1 &&
    !quantityError &&
    !!finalReason &&
    !moveError &&
    !moveNeedsTarget &&
    !!detail &&
    !loadingStock &&
    !saving;

  const after = action && qty ? action.effect(qty, totals) : null;

  const pickProduct = (p) => {
    setProduct(p);
    setSearch(p.name);
    setActionType(null);
    setQty(null);
  };
  const changeProduct = () => {
    setProduct(null);
    setSearch('');
    setActionType(null);
    setQty(null);
  };
  const pickAction = (value) => {
    setActionType(value);
    setQty(null);
    if (value !== 'MOVE') setToWarehouseId(undefined);
  };
  const setQuantity = (value) => {
    if (value === null || Number.isNaN(value)) return setQty(null);
    setQty(Math.trunc(value));
  };

  const submit = async () => {
    if (!canSave) return;
    try {
      const body = {
        countId: countId || (await openCount({ warehouseId }).unwrap()).data.id,
        type: actionType,
        productId: product.productId,
        quantity: qty,
        reason: finalReason,
        ...(actionType === 'MOVE' ? { toWarehouseId } : {}),
      };
      const signature = JSON.stringify(body);
      if (pendingEntry.current?.signature !== signature) {
        pendingEntry.current = { signature, id: crypto.randomUUID() };
      }
      const r = await save({ ...body, entryId: pendingEntry.current.id }).unwrap();
      pendingEntry.current = null;
      showReservations(r);
      toast.success(r?.message || `Saved: ${action.label.toLowerCase()} · ${fmtQty(qty)} pcs`);
      // Keep the product and action so repeated entries for one item are quick.
      setQty(null);
      setReason('');
      setCustomReason('');
      onRecorded?.();
    } catch (e) {
      toast.error(e?.data?.message || 'Could not save this change. Please try again.');
    }
  };

  const warehouseName = warehouses.find((warehouse) => warehouse.id === warehouseId)?.name || 'Selected godown';
  const warehouseOptions = warehouses.filter((warehouse) => warehouse.active && warehouse.id !== warehouseId).map((w) => ({ value: w.id, label: w.name }));
  const step1Done = !!product;
  const step2Done = !!action;

  return (
      <div className="inv-grid">
        {/* ---------- Guided entry ---------- */}
        <div>
          {/* Step 1 */}
          <section className={`inv-step ${step1Done ? 'is-done' : ''}`}>
            <StepHead
              n={1}
              label="Which product?"
              done={step1Done}
              hint={step1Done ? null : 'Type a name or code'}
            />
            {product ? (
              <div className="inv-chosen">
                <div>
                  <div className="inv-chosen__name">{product.name}</div>
                  <div className="inv-chosen__code">{product.companyCode || 'No company code'}</div>
                </div>
                <Button onClick={changeProduct}>Change</Button>
              </div>
            ) : (
              <>
                <input
                  className="inv-search"
                  placeholder="Search by name or company code"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoFocus
                />
                {debounced.length < 2 ? (
                  <div className="inv-empty">Type at least 2 letters or numbers.</div>
                ) : searching ? (
                  <Skeleton active paragraph={{ rows: 2 }} />
                ) : (found?.data || []).length ? (
                  <div className="inv-results">
                    {(found.data || []).map((p) => (
                      <button
                        key={p.productId}
                        type="button"
                        className="inv-result"
                        onClick={() => pickProduct(p)}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="inv-result__name">{p.name}</div>
                          <div className="inv-result__code">{p.companyCode || 'No company code'}</div>
                        </div>
                        <div className="inv-result__stock">
                          <strong>{fmtQty(p.available)}</strong>
                          available
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="No product matches. Check the spelling or the code."
                  />
                )}
              </>
            )}
          </section>

          {/* Step 2 */}
          <section className={`inv-step ${!step1Done ? 'is-locked' : ''} ${step2Done ? 'is-done' : ''}`}>
            <StepHead n={2} label="What happened?" done={step2Done} />
            {GROUPS.map((group) => (
              <div key={group} style={{ marginBottom: 12 }}>
                <div className="inv-feed-row__detail" style={{ marginBottom: 6 }}>
                  {group}
                </div>
                <div className="inv-actions">
                  {ACTIONS.filter((a) => a.group === group).map((a) => (
                    <button
                      key={a.value}
                      type="button"
                      className={`inv-action ${a.danger ? 'is-danger' : ''} ${actionType === a.value ? 'is-selected' : ''}`}
                      onClick={() => pickAction(a.value)}
                      aria-pressed={actionType === a.value}
                    >
                      <span className="inv-action__title">
                        {a.icon} {a.label}
                      </span>
                      <span className="inv-action__help">{a.help}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>

          {/* Step 3 */}
          <section className={`inv-step ${!step2Done ? 'is-locked' : ''}`}>
            <StepHead n={3} label="How much, and why?" />

            {action?.value === 'MOVE' && (
              <div className="inv-grid" style={{ marginBottom: 14, gap: 10 }}>
                <div>
                  <div className="inv-feed-row__detail" style={{ marginBottom: 4 }}>
                    From godown
                  </div>
                  <strong>{warehouseName}</strong>
                </div>
                <div>
                  <div className="inv-feed-row__detail" style={{ marginBottom: 4 }}>
                    To godown
                  </div>
                  <select
                    className="inv-search"
                    style={{ height: 44 }}
                    value={toWarehouseId || ''}
                    onChange={(e) => setToWarehouseId(e.target.value || undefined)}
                  >
                    <option value="">Choose a godown</option>
                    {warehouseOptions.map((w) => (
                      <option key={w.value} value={w.value}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="inv-qty">
              <button
                type="button"
                className="inv-qty__btn"
                aria-label="One less"
                disabled={!qty || qty <= 1}
                onClick={() => setQuantity((qty || 1) - 1)}
              >
                −
              </button>
              <input
                className="inv-qty__input"
                type="number"
                inputMode="numeric"
                min={1}
                aria-label="Pieces"
                placeholder="0"
                value={qty ?? ''}
                onChange={(e) =>
                  setQuantity(e.target.value === '' ? null : Number(e.target.value))
                }
              />
              <button
                type="button"
                className="inv-qty__btn"
                aria-label="One more"
                onClick={() => setQuantity((qty || 0) + 1)}
              >
                +
              </button>
              <span className="inv-qty__max">
                pieces
                {cap !== null && cap > 0 && (
                  <>
                    {' '}· up to {fmtQty(cap)} {capLabel}{' '}
                    <button type="button" onClick={() => setQuantity(cap)}>
                      use all
                    </button>
                  </>
                )}
              </span>
            </div>
            {quantityError && <div className="inv-error">{quantityError}</div>}
            {moveError && <div className="inv-error">{moveError}</div>}

            <div style={{ marginTop: 16 }}>
              <div className="inv-feed-row__detail" style={{ marginBottom: 6 }}>
                Reason (required, it is logged)
              </div>
              <div className="inv-chips">
                {ADJUST_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`inv-chip ${reason === r && !customReason ? 'is-selected' : ''}`}
                    onClick={() => {
                      setReason(r);
                      setCustomReason('');
                    }}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <input
                className="inv-search"
                style={{ height: 44, marginTop: 10, fontSize: 15 }}
                placeholder="Or describe it, e.g. broken while unloading"
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
              />
            </div>

            {after && (
              <div className="inv-preview" aria-live="polite">
                {action.value === 'MOVE' ? (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="inv-preview__label">After this change</div>
                    <div className="inv-preview__value">
                      {fmtQty(totals.onHand)} → {fmtQty(after.onHand)} <span>on hand in {warehouseName}</span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className="inv-preview__label">On hand after</div>
                      <div className="inv-preview__value">
                        {fmtQty(totals.onHand)}
                        <span>→</span>
                        {fmtQty(after.onHand)}
                      </div>
                    </div>
                    <div>
                      <div className="inv-preview__label">Damaged after</div>
                      <div className="inv-preview__value">
                        {fmtQty(totals.damaged)}
                        <span>→</span>
                        {fmtQty(after.damaged)}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              className="inv-save"
              disabled={!canSave || moveNeedsTarget}
              onClick={submit}
            >
              {saving
                ? 'Recording…'
                : action && product
                  ? `Record · ${action.label}${qty ? ` ${fmtQty(qty)} pcs` : ''}`
                  : 'Record stock entry'}
            </button>
            {!canSave && action && product && (
              <div className="inv-feed-row__detail" style={{ textAlign: 'center', marginTop: 8 }}>
                {!qty
                  ? 'Enter the number of pieces.'
                  : !finalReason
                    ? 'Choose or type a reason.'
                    : moveNeedsTarget
                      ? 'Choose the godown to move to.'
                      : ''}
              </div>
            )}
          </section>
        </div>

        {/* ---------- Context ---------- */}
        <div className="inv-stack">
          <section className="inv-card">
            <div className="inv-card__head">
              <span className="inv-card__title">
                {product ? product.name : 'Current stock'}
              </span>
              {loadingStock && <Tag>Loading…</Tag>}
            </div>
            {product ? (
              <>
                <div className="inv-tiles">
                  <div className="inv-tile">
                    <div className="inv-tile__value">{fmtQty(totals.onHand)}</div>
                    <div className="inv-tile__label">On hand</div>
                  </div>
                  <div className="inv-tile">
                    <div className="inv-tile__value">{fmtQty(available)}</div>
                    <div className="inv-tile__label">Available</div>
                  </div>
                  <div className={`inv-tile ${totals.damaged ? 'is-danger' : ''}`}>
                    <div className="inv-tile__value">{fmtQty(totals.damaged)}</div>
                    <div className="inv-tile__label">Damaged</div>
                  </div>
                </div>
                <div className="inv-feed-row__detail">
                  Reserved for orders: {fmtQty(totals.reserved)} · Incoming: {fmtQty(totals.incoming)}
                </div>
                {(detail?.balances || []).length > 1 && (
                  <div className="inv-chips" style={{ marginTop: 10 }}>
                    {detail.balances.map((w) => (
                      <Tag key={w.warehouseId}>
                        {w.warehouse}: {fmtQty(w.onHand)}
                      </Tag>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="inv-empty">Choose a product to see its stock here.</div>
            )}
          </section>


        </div>
      </div>
  );
}

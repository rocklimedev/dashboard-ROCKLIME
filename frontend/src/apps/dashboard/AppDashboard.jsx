import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ReloadOutlined } from '../../components/Common/AppIcons.js';
import { useGetAppDashboardQuery } from '../../api/analyticsApi';
import useCan from '../../utils/useCan';
import StockOverview from '../../concepts/Operations/OpsToday';
import useApps from '../useApps';
import Loader from '../../components/Common/Loader';
import './AppDashboard.css';

const PERIODS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

const formatValue = (value, format) => {
  const n = Number(value || 0);
  if (format === 'currency') return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  if (format === 'percent') return `${n}%`;
  return n.toLocaleString('en-IN');
};

/** Change against the previous period, e.g. "+12.5%". Null means no comparison. */
function ChangeChip({ value }) {
  if (value === null || value === undefined) return null;
  const up = value >= 0;
  return (
    <span className={`ad-change ${up ? 'ad-change--up' : 'ad-change--down'}`}>
      {up ? '▲' : '▼'} {Math.abs(value)}%
    </span>
  );
}

function KpiCard({ kpi }) {
  return (
    <div className="ad-kpi">
      <div className="ad-kpi__label">{kpi.label}</div>
      <div className="ad-kpi__value">{formatValue(kpi.value, kpi.format)}</div>
      <div className="ad-kpi__foot">
        <ChangeChip value={kpi.change} />
        {kpi.hint && <span className="ad-kpi__hint">{kpi.hint}</span>}
      </div>
    </div>
  );
}

function BarChartCard({ chart, color }) {
  const empty = chart.series.every((s) => !s.value);
  return (
    <section className="ad-card">
      <h3 className="ad-card__title">{chart.title}</h3>
      {empty ? (
        <p className="ad-empty">No activity in this period.</p>
      ) : (
        <ResponsiveContainer width="100%" height={230}>
          <BarChart data={chart.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
            <YAxis
              tick={{ fontSize: 11 }}
              width={64}
              tickFormatter={(v) => formatValue(v, chart.format)}
            />
            <Tooltip formatter={(v) => formatValue(v, chart.format)} />
            <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </section>
  );
}

function RankedListCard({ chart, color }) {
  const max = Math.max(1, ...chart.series.map((s) => s.value));
  return (
    <section className="ad-card">
      <h3 className="ad-card__title">{chart.title}</h3>
      {!chart.series.length ? (
        <p className="ad-empty">Nothing to show for this period.</p>
      ) : (
        <ul className="ad-list">
          {chart.series.map((row) => (
            <li key={row.label + row.meta} className="ad-list__row">
              <div className="ad-list__text">
                <span className="ad-list__label">{row.label}</span>
                {row.meta && <span className="ad-list__meta">{row.meta}</span>}
              </div>
              <div className="ad-list__bar-wrap">
                <div
                  className="ad-list__bar"
                  style={{ width: `${(row.value / max) * 100}%`, background: color }}
                />
              </div>
              <span className="ad-list__value">{formatValue(row.value, chart.format)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The dashboard for one app. Rendered by a route per app (see sidebarRoutes). */
export default function AppDashboard({ appKey }) {
  const apps = useApps();
  const app = apps.find((a) => a.key === appKey);
  const can = useCan();
  const catalogue = appKey === 'catalogue';
  const analytics = !catalogue || can('products', 'view');
  const stock = catalogue && app && !app.stockLocked && can('inventory', 'view');

  return (
    <div className="page-wrapper">
      <div className="content ad-wrap">
        {analytics && <Analytics key={appKey} app={app} appKey={appKey} />}
        {stock && <StockOverview />}
      </div>
    </div>
  );
}

function Analytics({ app, appKey }) {
  const color = app?.color || '#1677ff';
  const [days, setDays] = useState(30);

  // Date range is recomputed only when the period changes.
  const range = useMemo(() => {
    const to = new Date();
    const from = new Date(to.getTime() - (days - 1) * 864e5);
    from.setHours(0, 0, 0, 0);
    return { from: from.toISOString(), to: to.toISOString() };
  }, [days]);

  const { data, error, isLoading, isFetching, refetch } = useGetAppDashboardQuery({
    appKey,
    ...range,
  });

  const forbidden = error?.status === 403;

  return (
    <>
      <header className="ad-header">
        <div>
          <h1 className="ad-title">{app?.name || 'Dashboard'} dashboard</h1>
          <p className="ad-subtitle">
            {data?.period
              ? `Last ${data.period.days} day${data.period.days === 1 ? '' : 's'} · compared with the previous ${data.period.days} days`
              : 'Loading…'}
          </p>
        </div>
        <div className="ad-header__actions">
          <div className="ad-periods" role="group" aria-label="Period">
            {PERIODS.map((p) => (
              <button
                key={p.days}
                type="button"
                className={`ad-period${days === p.days ? ' ad-period--active' : ''}`}
                onClick={() => setDays(p.days)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="ad-refresh"
            onClick={() => refetch()}
            aria-label="Refresh"
            disabled={isFetching}
          >
            <ReloadOutlined spin={isFetching} />
          </button>
        </div>
      </header>

      {isLoading && (
        <div className="ad-state">
          <Loader size="large" />
        </div>
      )}

      {forbidden && <div className="ad-state">You do not have access to this dashboard.</div>}

      {error && !forbidden && !isLoading && (
        <div className="ad-state">
          Could not load the dashboard.{' '}
          <button type="button" className="ad-retry" onClick={() => refetch()}>
            Try again
          </button>
        </div>
      )}

      {data && (
        <>
          <div className="ad-kpis">
            {data.kpis.map((kpi) => (
              <KpiCard key={kpi.id} kpi={kpi} />
            ))}
          </div>
          <div className="ad-charts">
            {data.charts.map((chart) =>
              chart.kind === 'list' ? (
                <RankedListCard key={chart.id} chart={chart} color={color} />
              ) : (
                <BarChartCard key={chart.id} chart={chart} color={color} />
              ),
            )}
          </div>
        </>
      )}
    </>
  );
}

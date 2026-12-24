import { recordProps } from '../../components/Common/recordProps';
import { useState } from 'react';
import PageHeader from '../../components/Common/PageHeader';
import ListToolbar from '../../components/Common/ListToolbar';
import ListPagination from '../../components/Common/ListPagination';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Badge, Button, Table, Tabs, Tag, Typography } from 'antd';
import { InboxOutlined } from '../../components/Common/AppIcons.js';
import dayjs from 'dayjs';
import { useGetReceivablePosQuery } from '../../api/stockApi';
import { useGetPurchaseOrderByIdQuery } from '../../api/poApi';
import PoReceivingPanel from '../../components/Stock/PoReceivingPanel';
import Loader from '../../components/Common/Loader';
import InventoryShell from './InventoryShell';
import './inventory.css';

function GrnWorkspace({ id, onClose }) {
  const navigate = useNavigate();
  const { data, isLoading, error } = useGetPurchaseOrderByIdQuery(id, {
    refetchOnMountOrArgChange: true,
  });
  const po = data?.purchaseOrder || data?.data || data;
  return (
    <InventoryShell
      title="GRN workspace"
      subtitle={[po?.poNumber, po?.vendor?.vendorName].filter(Boolean).join(' · ')}
      actions={
        <>
          {po?.id && (
            <Button type="link" onClick={() => navigate(`/po/${po.id}`)}>
              Open purchase order
            </Button>
          )}
          <Button onClick={onClose}>Back to Receive goods</Button>
        </>
      }
    >
      {isLoading ? (
        <Loader />
      ) : error || !po?.id ? (
        <Alert type="error" message={error?.data?.message || 'Purchase order unavailable'} />
      ) : (
        <PoReceivingPanel po={po} workspace />
      )}
    </InventoryShell>
  );
}

const statuses = {
  confirmed: ['Confirmed', 'blue'],
  partial_delivered: ['Part received', 'gold'],
  delivered: ['Completed', 'green'],
};
const tabs = [
  ['all', 'All', () => true],
  ['active', 'To receive', (r) => r.status !== 'delivered'],
  ['confirmed', 'Confirmed', (r) => r.status === 'confirmed'],
  ['partial', 'Part received', (r) => r.status === 'partial_delivered'],
  ['late', 'Late', (r) => r.late],
  ['completed', 'Completed', (r) => r.status === 'delivered'],
];
const dateLabel = (value) => (value ? dayjs(value).format('D MMM YYYY') : '—');
const compareDates = (a, b, direction = 1) =>
  a && b ? direction * (dayjs(a).valueOf() - dayjs(b).valueOf()) : Number(!a) - Number(!b);
const sorts = {
  default: ['Open orders first', null],
  newest: ['Newest first', (a, b) => compareDates(a.orderDate, b.orderDate, -1)],
  soonest: [
    'Expected (soonest)',
    (a, b) => compareDates(a.expectDeliveryDate, b.expectDeliveryDate),
  ],
  latest: [
    'Expected (latest)',
    (a, b) => compareDates(a.expectDeliveryDate, b.expectDeliveryDate, -1),
  ],
  amount: ['Amount (highest)', (a, b) => Number(b.totalAmount) - Number(a.totalAmount)],
};

export default function ReceiveGoods() {
  const [params, setParams] = useSearchParams();
  const open = params.get('po');
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('default');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const { data, isFetching, error } = useGetReceivablePosQuery(undefined, {
    skip: !!open,
    refetchOnMountOrArgChange: true,
  });
  if (open) return <GrnWorkspace key={open} id={open} onClose={() => setParams({})} />;
  const rows = data?.data || [];
  const counts = Object.fromEntries(
    tabs.map(([key, , matches]) => [key, rows.filter(matches).length]),
  );
  const matches = tabs.find(([key]) => key === tab)[2];
  const query = search.trim().toLowerCase();
  const filtered = rows.filter(
    (r) =>
      matches(r) &&
      [r.poNumber, r.vendor].some((value) =>
        String(value ?? '')
          .toLowerCase()
          .includes(query),
      ),
  );
  if (sorts[sort][1]) filtered.sort(sorts[sort][1]);
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / limit)));
  const visible = filtered.slice((current - 1) * limit, current * limit);
  const columns = [
    {
      title: 'Purchase order',
      dataIndex: 'poNumber',
      render: (value, r) => (
        <div>
          <Link className="fw-medium" to={'/po/' + r.id} onClick={(e) => e.stopPropagation()}>
            {value}
          </Link>
          <div>
            <Typography.Text type="secondary" className="small">
              {dateLabel(r.orderDate)}
            </Typography.Text>
          </div>
        </div>
      ),
    },
    { title: 'Vendor', dataIndex: 'vendor', render: (v) => v || '—' },
    {
      title: 'Status',
      dataIndex: 'status',
      render: (s) => <Tag color={statuses[s]?.[1]}>{statuses[s]?.[0] || s}</Tag>,
    },
    {
      title: 'Amount',
      dataIndex: 'totalAmount',
      align: 'right',
      render: (v) =>
        v == null ? (
          '—'
        ) : (
          <strong>₹{Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>
        ),
    },
    {
      title: 'Expected delivery',
      dataIndex: 'expectDeliveryDate',
      render: (v, r) => (
        <Typography.Text type={r.late ? 'danger' : !v ? 'secondary' : undefined} strong={r.late}>
          {v ? dateLabel(v) : 'No date given'}
          {r.late ? ' · Late' : ''}
        </Typography.Text>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      align: 'right',
      render: (_, r) => (
        <Button
          type={r.status === 'delivered' ? 'default' : 'primary'}
          icon={<InboxOutlined />}
          onClick={(e) => {
            e.stopPropagation();
            setParams({ po: r.id });
          }}
        >
          {r.status === 'delivered' ? 'View GRNs' : 'Receive'}
        </Button>
      ),
    },
  ];
  return (
    <div className="page-wrapper">
      <div className="content">
        <PageHeader
          title="Receive goods"
          subtitle={
            data
              ? [counts.active + ' to receive', counts.late ? counts.late + ' late' : null]
                  .filter(Boolean)
                  .join(' · ')
              : 'Record arrivals and review goods received notes'
          }
        />
        <div className="card-body">
          <Tabs
            activeKey={tab}
            onChange={(key) => {
              setTab(key);
              setPage(1);
            }}
            items={tabs.map(([key, label]) => {
              const danger = key === 'late' && counts.late > 0;
              return {
                key,
                label: (
                  <span>
                    {label}{' '}
                    {data && (
                      <Badge
                        count={counts[key]}
                        showZero
                        overflowCount={9999}
                        color={danger ? '#cf1322' : undefined}
                        style={danger ? undefined : { background: '#f0f0f0', color: '#595959' }}
                      />
                    )}
                  </span>
                ),
              };
            })}
          />
          <ListToolbar
            exportTitle="Receive goods"
            exportData={visible.map((r) => ({
              'Purchase order': r.poNumber,
              'Order date': dateLabel(r.orderDate),
              Vendor: r.vendor,
              Status: statuses[r.status]?.[0] || r.status,
              Amount: r.totalAmount,
              'Expected delivery': dateLabel(r.expectDeliveryDate),
              Late: r.late ? 'Yes' : 'No',
            }))}
            search={{
              placeholder: 'Search PO number or vendor',
              value: search,
              onChange: (e) => {
                setSearch(e.target.value);
                setPage(1);
              },
            }}
            filters={[
              {
                key: 'sort',
                type: 'select',
                props: {
                  value: sort,
                  onChange: (v) => {
                    setSort(v);
                    setPage(1);
                  },
                  options: Object.entries(sorts).map(([value, [label]]) => ({ value, label })),
                },
              },
            ]}
            onClear={() => {
              setSearch('');
              setSort('default');
              setPage(1);
              setTab('all');
            }}
          />
          {error ? (
            <Alert
              type="error"
              showIcon
              message={error.data?.message || 'Could not load purchase orders'}
            />
          ) : (
            <>
              <Table
                className="erp-list-table"
                rowKey="id"
                columns={columns}
                dataSource={visible}
                loading={isFetching}
                size="middle"
                scroll={{ x: 'max-content' }}
                pagination={false}
                rowClassName={(r) => (r.late ? 'order-row-late' : '')}
                onRow={(r) => recordProps(() => setParams({ po: r.id }))}
                locale={{
                  emptyText: !rows.length
                    ? 'Confirm a purchase order to see it here.'
                    : tab === 'late' && !query
                      ? 'No late deliveries'
                      : 'No purchase orders match these filters',
                }}
              />
              <ListPagination
                itemLabel="purchase orders"
                current={current}
                pageSize={limit}
                total={filtered.length}
                showSizeChanger
                onChange={(next, size) => {
                  setPage(next);
                  setLimit(size);
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

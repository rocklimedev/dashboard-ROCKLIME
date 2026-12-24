import { recordProps } from '../../components/Common/recordProps';
import RecordActions from '../../components/Common/RecordActions';
import { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { Alert, Card, Descriptions, Space, Spin, Table, Tag } from 'antd';
import { useGetDeliveryChallanQuery, useGetDeliveryChallansQuery } from '../../api/orderApi';
import DeliveryChallanButton from '../../components/Orders/DeliveryChallanButton';
import ServerPdfFrame from '../../components/Common/ServerPdfFrame';
import { CarOutlined, FileTextOutlined } from '../../components/Common/AppIcons.js';
import ListToolbar from '../../components/Common/ListToolbar';
import ListPagination from '../../components/Common/ListPagination';
import GatePassLayout from './GatePassLayout';

const listPath = '/orders/delivery-challans';
const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});
const formatDate = (value) => (value ? dateTime.format(new Date(value)) : '—');
const reference = (row) => (row.orderId ? row.orderNo : row.quotationRef || row.orderNo);

function ChallanActions({ row }) {
  const items = [
    {
      key: 'dispatch',
      icon: <CarOutlined />,
      label: <Link to={'/dispatch/' + row.id}>View dispatch</Link>,
    },
    row.orderId && {
      key: 'order',
      icon: <FileTextOutlined />,
      label: <Link to={'/order/' + row.orderId}>View order</Link>,
    },
  ].filter(Boolean);
  return (
    <Space size={4}>
      <DeliveryChallanButton
        dispatchId={row.id}
        compact={!!row.challanNo}
        size="small"
        label={row.challanNo ? 'Download PDF' : 'Generate PDF'}
      />
      <RecordActions
        items={items}
        label={'More actions for ' + (row.challanNo || reference(row))}
      />
    </Space>
  );
}

const columns = [
  {
    title: 'Challan',
    key: 'challan',
    render: (_, row) => (
      <Link to={`${listPath}/${row.id}`}>{row.challanNo || 'Prepare challan'}</Link>
    ),
  },
  {
    title: 'Order / quotation',
    key: 'reference',
    render: (_, row) =>
      row.orderId ? <Link to={'/order/' + row.orderId}>{reference(row)}</Link> : reference(row),
  },
  {
    title: 'Dispatch',
    dataIndex: 'dispatchNumber',
    render: (number, row) => <Link to={'/dispatch/' + row.id}>#{number}</Link>,
  },
  { title: 'Delivered on', dataIndex: 'deliveredAt', render: formatDate },
  { title: 'Received by', dataIndex: 'receivedBy', render: (value) => value || '—' },
  { title: 'Quantity', dataIndex: 'totalQuantity', align: 'right' },
  {
    title: 'Status',
    dataIndex: 'challanNo',
    render: (value) => (
      <Tag color={value ? 'green' : 'default'}>{value ? 'Generated' : 'Pending'}</Tag>
    ),
  },
  {
    title: 'Actions',
    key: 'actions',
    fixed: 'right',
    width: 180,
    render: (_, row) => <ChallanActions row={row} />,
  },
];

export default function DeliveryChallans() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ search: '', page: 1, limit: 25 });
  const { currentData, isFetching, error } = useGetDeliveryChallansQuery(filters);
  const rows = currentData?.data || [];
  useEffect(() => {
    const value = search.trim();
    if (value === filters.search) return;
    const timer = setTimeout(
      () => {
        setFilters((previous) => ({ ...previous, search: value, page: 1 }));
      },
      value ? 300 : 0,
    );
    return () => clearTimeout(timer);
  }, [search, filters.search]);

  return (
    <GatePassLayout
      title="Delivery Challans"
      subtitle="Prepare and download challans for delivered dispatches"
    >
      <div className="card-body">
        <ListToolbar
          exportTitle="Delivery Challans"
          exportData={rows.map((row) => ({
            Challan: row.challanNo || 'Pending',
            'Order / quotation': reference(row),
            Dispatch: row.dispatchNumber,
            'Delivered on': formatDate(row.deliveredAt),
            'Received by': row.receivedBy || '—',
            Quantity: row.totalQuantity,
            Status: row.challanNo ? 'Generated' : 'Pending',
          }))}
          search={{
            'aria-label': 'Search delivery challans',
            placeholder: 'Search challan, order, quotation or receiver',
            value: search,
            onChange: (event) => setSearch(event.target.value),
            onPressEnter: () =>
              setFilters((previous) => ({ ...previous, search: search.trim(), page: 1 })),
          }}
          onClear={() => {
            setSearch('');
            setFilters((previous) => ({ ...previous, search: '', page: 1 }));
          }}
        />
        {error ? (
          <Alert
            type="error"
            showIcon
            message={error.data?.message || 'Could not load delivery challans.'}
          />
        ) : (
          <>
            <Table
              onRow={(record) => recordProps(() => navigate(listPath + '/' + record.id))}
              className="erp-list-table"
              rowKey="id"
              columns={columns}
              dataSource={rows}
              loading={isFetching}
              size="middle"
              scroll={{ x: 'max-content' }}
              locale={{ emptyText: 'No delivered dispatches found.' }}
              pagination={false}
            />
            <ListPagination
              itemLabel="challans"
              current={filters.page}
              pageSize={filters.limit}
              total={currentData?.total || 0}
              showSizeChanger
              pageSizeOptions={[10, 25, 50, 100]}
              onChange={(page, limit) => setFilters((previous) => ({ ...previous, page, limit }))}
            />
          </>
        )}
      </div>
    </GatePassLayout>
  );
}

export function DeliveryChallanDetails() {
  const { id } = useParams();
  const { currentData, isFetching, error } = useGetDeliveryChallanQuery(id);
  const { dispatch, challan } = currentData || {};
  const saved = challan?.document;
  const details = dispatch && [
    ['Order / quotation', reference(dispatch)],
    ['Dispatch', `#${dispatch.dispatchNumber}`],
    ['Delivered on', formatDate(saved?.deliveryDate ?? dispatch.deliveredAt)],
    ['Received by', saved ? saved.receivedBy : dispatch.receivedBy],
    [
      'Quantity',
      saved?.lines.reduce((total, line) => total + line.quantity, 0) ?? dispatch.totalQuantity,
    ],
    ...(saved
      ? [
          ['Consignee', saved.consignee],
          ['Invoice', saved.invoiceNo],
          ['Site address', saved.address],
        ]
      : []),
  ];

  return (
    <GatePassLayout
      title={challan?.challanNo || 'Delivery Challan Details'}
      actions={
        <Space wrap>
          <Link to={listPath}>Back to delivery challans</Link>
          {dispatch && (
            <DeliveryChallanButton
              dispatchId={id}
              label={challan ? 'Download PDF' : 'Generate and download PDF'}
            />
          )}
        </Space>
      }
    >
      {error && (
        <Alert
          type="error"
          showIcon
          message={error.data?.message || 'Could not load the delivery challan.'}
        />
      )}
      {!dispatch && isFetching && <Spin />}
      {dispatch && (
        <Card>
          <Space direction="vertical" className="w-100" size="middle">
            <Space wrap>
              <Tag color={challan ? 'green' : 'default'}>{challan ? 'Generated' : 'Pending'}</Tag>
              <Link to={`/dispatch/${id}`}>View dispatch</Link>
              {dispatch.orderId && <Link to={`/order/${dispatch.orderId}`}>View order</Link>}
            </Space>
            <Descriptions
              bordered
              size="small"
              column={{ xs: 1, sm: 2, lg: 3 }}
              items={details.map(([label, children]) => ({
                key: label,
                label,
                children: children ?? '—',
              }))}
            />
            {challan && (
              <ServerPdfFrame
                path={`/order/delivery-challans/${encodeURIComponent(id)}/pdf`}
                title={`Delivery challan ${challan.challanNo}`}
              />
            )}
          </Space>
        </Card>
      )}
    </GatePassLayout>
  );
}

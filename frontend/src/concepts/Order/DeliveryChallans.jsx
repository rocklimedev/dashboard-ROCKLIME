import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Card, Descriptions, Input, Space, Spin, Table, Tag } from 'antd';
import { useGetDeliveryChallanQuery, useGetDeliveryChallansQuery } from '../../api/orderApi';
import DeliveryChallanButton from '../../components/Orders/DeliveryChallanButton';
import ServerPdfFrame from '../../components/Common/ServerPdfFrame';
import GatePassLayout from './GatePassLayout';

const listPath = '/orders/delivery-challans';
const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});
const formatDate = (value) => (value ? dateTime.format(new Date(value)) : '—');
const reference = (row) => (row.orderId ? row.orderNo : row.quotationRef || row.orderNo);

const columns = [
  {
    title: 'Challan',
    key: 'challan',
    render: (_, row) => (
      <Link to={`${listPath}/${row.id}`}>{row.challanNo || 'Prepare challan'}</Link>
    ),
  },
  { title: 'Order / quotation', key: 'reference', render: (_, row) => reference(row) },
  { title: 'Dispatch', dataIndex: 'dispatchNumber', render: (number) => `#${number}` },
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
];

export default function DeliveryChallans() {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ search: '', page: 1, limit: 25 });
  const { currentData, isFetching, error } = useGetDeliveryChallansQuery(filters);
  const submitSearch = (value) =>
    setFilters((previous) => ({ ...previous, search: value.trim(), page: 1 }));

  return (
    <GatePassLayout title="Delivery Challans">
      <Card>
        <Space direction="vertical" className="w-100" size="middle">
          <Input.Search
            aria-label="Search delivery challans"
            placeholder="Search challan, order, quotation or receiver"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onSearch={submitSearch}
            allowClear
            enterButton="Search"
          />
          {error && (
            <Alert
              type="error"
              showIcon
              message={error.data?.message || 'Could not load delivery challans.'}
            />
          )}
          <Table
            rowKey="id"
            columns={columns}
            dataSource={currentData?.data || []}
            loading={isFetching}
            scroll={{ x: 780 }}
            locale={{ emptyText: 'No delivered dispatches found.' }}
            pagination={{
              current: filters.page,
              pageSize: filters.limit,
              total: currentData?.total || 0,
              showSizeChanger: true,
              pageSizeOptions: [10, 25, 50, 100],
              onChange: (page, limit) =>
                setFilters((previous) => ({
                  ...previous,
                  page: limit === previous.limit ? page : 1,
                  limit,
                })),
            }}
          />
        </Space>
      </Card>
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

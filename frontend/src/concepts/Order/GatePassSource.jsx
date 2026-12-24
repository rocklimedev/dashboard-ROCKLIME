import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Input,
  Popconfirm,
  Space,
  Spin,
  Steps,
  Table,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import {
  useGetGatePassOrdersQuery,
  useGetGatePassSourceQuery,
  useGetOrderDispatchesQuery,
} from '../../api/orderApi';

function Retry({ query }) {
  return (
    <Alert
      type="error"
      showIcon
      message={query.error?.data?.message || 'Could not load records.'}
      action={<Button onClick={() => query.refetch()}>Retry</Button>}
    />
  );
}

export default function GatePassSource({ children, saving }) {
  const [order, setOrder] = useState();
  const [dispatchId, setDispatchId] = useState();
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const orders = useGetGatePassOrdersQuery(
    { search, page },
    { skip: !!order, refetchOnMountOrArgChange: true },
  );
  const batches = useGetOrderDispatchesQuery(order?.id, {
    skip: !order,
    refetchOnMountOrArgChange: true,
  });
  const dispatches = (batches.currentData?.dispatches || []).filter((d) => d.orderId === order?.id);
  const dispatch = dispatches.find((d) => d.id === dispatchId);
  const source = useGetGatePassSourceQuery(dispatchId, {
    skip: !dispatch,
    refetchOnMountOrArgChange: true,
  });
  const pass = source.currentData;
  const ready = !!(
    dispatch &&
    pass?.source === 'dispatch' &&
    pass.id === dispatchId &&
    pass.orderId === order.id
  );
  function changeOrder() {
    setOrder(undefined);
    setDispatchId(undefined);
  }
  function searchOrders(value) {
    setPage(1);
    setSearch(value.trim());
  }
  return (
    <div className="gate-pass-workspace">
      <Steps
        size="small"
        current={ready ? 2 : order ? 1 : 0}
        items={[
          { title: 'Select order' },
          { title: 'Select dispatch' },
          { title: 'Review and save' },
        ]}
      />
      {!order ? (
        <Card title="Select an order">
          <Input.Search
            aria-label="Search orders"
            placeholder="Search by order number or customer"
            enterButton="Search"
            allowClear
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              if (!e.target.value) searchOrders('');
            }}
            onSearch={searchOrders}
          />
          <Typography.Paragraph type="secondary" className="mt-2">
            Only orders with recorded dispatches are shown.
          </Typography.Paragraph>
          {orders.isError ? (
            <Retry query={orders} />
          ) : (
            <>
              <Table
                className="erp-list-table"
                rowKey="id"
                pagination={false}
                scroll={{ x: 620 }}
                loading={orders.isFetching}
                dataSource={orders.currentData?.orders || []}
                locale={{ emptyText: 'No dispatched orders found.' }}
                columns={[
                  {
                    title: 'Order',
                    dataIndex: 'orderNo',
                    render: (no, o) => <Link to={`/order/${o.id}`}>{no}</Link>,
                  },
                  { title: 'Customer', dataIndex: 'customer' },
                  { title: 'Dispatches', dataIndex: 'dispatchCount' },
                  {
                    title: 'Action',
                    width: 145,
                    render: (_, o) => (
                      <Button type="primary" onClick={() => setOrder(o)}>
                        Select order
                      </Button>
                    ),
                  },
                ]}
              />
              {(page > 1 || orders.currentData?.hasMore) && (
                <div className="gate-pass-pager">
                  <Button
                    disabled={orders.isFetching || page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </Button>
                  Page {page}
                  <Button
                    disabled={orders.isFetching || !orders.currentData?.hasMore}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>
      ) : (
        <>
          <Card size="small">
            <div className="gate-pass-source">
              <Space wrap>
                <Link to={`/order/${order.id}`}>{order.orderNo}</Link>
                <Typography.Text>{order.customer}</Typography.Text>
                {dispatch && (
                  <Link to={`/dispatch/${dispatch.id}`}>Dispatch #{dispatch.dispatchNumber}</Link>
                )}
                {dispatch && (
                  <Typography.Text type="secondary">{dispatch.totalQuantity} units</Typography.Text>
                )}
              </Space>
              {ready ? (
                <Popconfirm
                  title="Change selection?"
                  description="Unsaved gate pass details will be cleared."
                  okText="Change dispatch"
                  onConfirm={() => setDispatchId(undefined)}
                >
                  <Button disabled={saving}>Change dispatch</Button>
                </Popconfirm>
              ) : (
                <Button onClick={changeOrder}>Change order</Button>
              )}
            </div>
          </Card>
          {batches.isError ? (
            <Retry query={batches} />
          ) : !dispatch ? (
            <Card title="Select a dispatch">
              <Table
                className="erp-list-table"
                rowKey="id"
                dataSource={dispatches}
                loading={batches.isFetching}
                scroll={{ x: 740 }}
                pagination={false}
                locale={{ emptyText: 'No dispatches found for this order. Choose another order.' }}
                columns={[
                  { title: 'Dispatch', dataIndex: 'dispatchNumber', render: (n) => '#' + n },
                  {
                    title: 'Date',
                    dataIndex: 'dispatchDate',
                    render: (d) => (d ? dayjs(d).format('D MMM YYYY') : '—'),
                  },
                  { title: 'Vehicle', render: (_, d) => d.vehicleNo || d.carrier || '—' },
                  { title: 'Quantity', dataIndex: 'totalQuantity' },
                  { title: 'Status', dataIndex: 'status' },
                  {
                    title: 'Action',
                    width: 165,
                    render: (_, d) => (
                      <Button type="primary" onClick={() => setDispatchId(d.id)}>
                        Select dispatch
                      </Button>
                    ),
                  },
                ]}
              />
            </Card>
          ) : source.isError ? (
            <Retry query={source} />
          ) : ready ? (
            children({
              ...pass,
              reference: order.orderNo + ' / Dispatch #' + dispatch.dispatchNumber,
              timeOut: new Date(),
              actualReturn: null,
            })
          ) : source.isFetching ? (
            <Spin />
          ) : (
            <Alert
              type="error"
              message="This dispatch does not belong to the selected order. Choose another order."
            />
          )}
        </>
      )}
    </div>
  );
}

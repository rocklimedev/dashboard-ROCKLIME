import { useGetQuotationByIdQuery } from '../../api/quotationApi';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, Descriptions, Input, Space, Spin, Table, Tag } from 'antd';
import { CarOutlined, HistoryOutlined, ReloadOutlined } from '../../components/Common/AppIcons.js';
import dayjs from 'dayjs';
import { useGetAllOrdersQuery, useGetOrderDetailsQuery } from '../../api/orderApi';
import PageHeader from '../../components/Common/PageHeader';
import { DispatchForm } from '../../components/modals/DispatchModal';

const statuses = ['PREPARING', 'CHECKING', 'INVOICE', 'PARTIALLY_DISPATCHED'];
const statusLabel = (status) =>
  status
    ?.replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (s) => s.toUpperCase());
const customer = (order) => order.customer?.name || order.customerName || '—';
const dueDate = (date) => (date ? dayjs(date).format('D MMM YYYY') : '—');

function OrderDispatch({ id, onChange, draft }) {
  const navigate = useNavigate();
  const { currentData, isFetching, isError, refetch } = useGetOrderDetailsQuery(id, {
    refetchOnMountOrArgChange: true,
  });
  const order = currentData?.order;
  if (isFetching && !order)
    return (
      <Card>
        <Spin /> Loading order…
      </Card>
    );
  if (
    isError ||
    !order ||
    (!statuses.includes(order.status) && order.status !== 'PARTIALLY_DELIVERED')
  ) {
    return (
      <Alert
        showIcon
        type={isError ? 'error' : 'warning'}
        message={
          isError ? 'Could not load the order.' : 'This order is no longer available for dispatch.'
        }
        action={
          <Space wrap>
            <Button onClick={refetch}>Retry</Button>
            <Button onClick={onChange}>Choose another order</Button>
          </Space>
        }
      />
    );
  }
  return (
    <>
      <Card className="mb-3" size="small">
        <Descriptions
          size="small"
          column={{ xs: 1, sm: 2, lg: 4 }}
          items={[
            {
              key: 'order',
              label: 'Order',
              children: <Link to={`/order/${id}`}>{order.orderNo}</Link>,
            },
            { key: 'customer', label: 'Customer', children: customer(order) },
            { key: 'due', label: 'Due date', children: dueDate(order.dueDate) },
            { key: 'status', label: 'Status', children: <Tag>{statusLabel(order.status)}</Tag> },
          ]}
        />
      </Card>
      <DispatchForm
        key={id}
        workspace
        draft={draft}
        order={order}
        onClose={onChange}
        onSuccess={(result) =>
          navigate(result?.dispatch?.id ? `/dispatch/${result.dispatch.id}` : `/order/${id}`)
        }
      />
    </>
  );
}

export default function CreateDispatch() {
  const [params, setParams] = useSearchParams();
  const quotationId = params.get('quotationId');
  const orderId = quotationId ? null : params.get('orderId');
  const quote = useGetQuotationByIdQuery(quotationId, {
    skip: !quotationId,
    refetchOnMountOrArgChange: true,
  });
  const location = useLocation();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => location.state?.dispatchDraft);
  useEffect(() => {
    if (location.state?.dispatchDraft) {
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, [location, navigate]);
  const setOrderId = (id) => {
    setDraft(undefined);
    setParams(id ? { orderId: id } : {});
  };
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const { currentData, isFetching, isError, refetch } = useGetAllOrdersQuery(
    {
      status: statuses.join(','),
      search,
      page,
      limit,
      sort: 'dueDate_asc',
    },
    { skip: !!orderId || !!quotationId, refetchOnMountOrArgChange: true },
  );
  const searchOrders = (value) => {
    setSearch(value.trim());
    setPage(1);
  };
  const columns = [
    {
      title: 'Order',
      dataIndex: 'orderNo',
      render: (number, order) => <Link to={`/order/${order.id}`}>{number}</Link>,
    },
    { title: 'Customer', render: (_, order) => customer(order) },
    { title: 'Due date', dataIndex: 'dueDate', render: dueDate },
    {
      title: 'Status',
      dataIndex: 'status',
      render: (status) => (
        <Tag color={status === 'PARTIALLY_DISPATCHED' ? 'orange' : 'blue'}>
          {statusLabel(status)}
        </Tag>
      ),
    },
    {
      title: 'Units sent',
      render: (_, order) =>
        order.orderedQty != null ? `${order.dispatchedQty ?? 0} / ${order.orderedQty}` : '—',
    },
    {
      title: 'Action',
      fixed: 'right',
      width: 166,
      render: (_, order) => (
        <Button type="primary" icon={<CarOutlined />} onClick={() => setOrderId(order.id)}>
          Start dispatch
        </Button>
      ),
    },
  ];
  return (
    <div className="page-wrapper">
      <PageHeader
        title="Create dispatch"
        subtitle={
          orderId || quotationId
            ? 'Review remaining quantities, transport and documents'
            : 'Select an order to prepare a full or partial dispatch'
        }
        extra={
          <Link to="/orders/dispatch/all">
            <Button icon={<HistoryOutlined />}>Dispatch history</Button>
          </Link>
        }
      />
      <div className="content">
        {quotationId ? (
          quote.isError ? (
            <Alert
              type="error"
              message="Could not load quotation"
              action={<Button onClick={quote.refetch}>Retry</Button>}
            />
          ) : !quote.currentData ? (
            <Spin />
          ) : (
            <DispatchForm
              key={quotationId}
              workspace
              quotation={quote.currentData}
              draft={String(draft?.quotationId) === quotationId ? draft : undefined}
              onClose={() => navigate('/orders/from-quotation')}
              onSuccess={({ dispatch }) => navigate('/dispatch/' + dispatch.id, { replace: true })}
            />
          )
        ) : orderId ? (
          <OrderDispatch
            draft={String(draft?.orderId) === orderId ? draft : undefined}
            id={orderId}
            onChange={() => setOrderId(null)}
          />
        ) : (
          <Card
            title={
              <Space wrap>
                Select an order
                <Link to="/orders/from-quotation">
                  <Button>Dispatch from quotation</Button>
                </Link>
              </Space>
            }
            extra={
              <Button icon={<ReloadOutlined />} loading={isFetching} onClick={refetch}>
                Refresh
              </Button>
            }
          >
            <Input.Search
              className="mb-3"
              aria-label="Search orders"
              placeholder="Search by order number or customer"
              value={term}
              allowClear
              enterButton="Search"
              onChange={(e) => {
                setTerm(e.target.value);
                if (!e.target.value) searchOrders('');
              }}
              onSearch={searchOrders}
            />
            {isError ? (
              <Alert
                type="error"
                showIcon
                message="Could not load orders. Use Refresh to try again."
              />
            ) : (
              <Table
                rowKey="id"
                columns={columns}
                loading={isFetching}
                scroll={{ x: 840 }}
                dataSource={currentData?.data || []}
                locale={{
                  emptyText: search
                    ? 'No eligible orders match this search.'
                    : 'No orders are awaiting dispatch.',
                }}
                pagination={{
                  current: page,
                  pageSize: limit,
                  total: currentData?.pagination?.total || 0,
                  showSizeChanger: true,
                  showTotal: (total) => total + ' orders',
                  onChange: (next, size) => {
                    setPage(size !== limit ? 1 : next);
                    setLimit(size);
                  },
                }}
              />
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

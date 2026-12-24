import PageHeader from '../../components/Common/PageHeader';
import './ProductInventoryPage.styles.css';
import React, { useMemo } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Empty,
  Image,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  ArrowUpOutlined,
  ClockCircleOutlined,
} from '../../components/Common/AppIcons.js';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';

import { useGetHistoryByProductIdQuery, useGetProductByIdQuery } from '../../api/productApi';

import { useGetAllUsersQuery } from '../../api/userApi';

const { Text } = Typography;

const actionMap = {
  'add-stock': {
    label: 'Stock In',
    type: 'in',
  },
  'remove-stock': {
    label: 'Stock Out',
    type: 'out',
  },
  sale: {
    label: 'Sale',
    type: 'out',
  },
  return: {
    label: 'Return',
    type: 'in',
  },
  adjustment: {
    label: 'Adjustment',
    type: 'neutral',
  },
  correction: {
    label: 'Correction',
    type: 'neutral',
  },
};

const formatDateTime = (date) => {
  if (!date || !dayjs(date).isValid()) return '—';
  return dayjs(date).format('DD MMM YYYY, hh:mm A');
};

const formatDate = (date) => {
  if (!date || !dayjs(date).isValid()) return '—';
  return dayjs(date).format('DD MMM YYYY');
};

const formatCurrency = (value) => Number(value || 0).toLocaleString('en-IN');

const getInitials = (name) => {
  if (!name || name === 'System') return 'SY';

  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
};

const ProductInventoryPage = () => {
  const navigate = useNavigate();
  const { id } = useParams();

  const {
    data: product,
    isLoading: productLoading,
    error: productError,
  } = useGetProductByIdQuery(id);

  const {
    data: historyResponse,
    isLoading: historyLoading,
    error: historyError,
  } = useGetHistoryByProductIdQuery(id);

  const { data: usersData } = useGetAllUsersQuery();

  const userMap = useMemo(() => {
    const map = {};

    usersData?.users?.forEach((user) => {
      map[user.userId] = user.name || user.username || user.email || 'Unknown User';
    });

    return map;
  }, [usersData]);

  const dataSource = historyResponse?.history || [];

  const sellingPrice = Number(
    product?.metaDetails?.find((item) => item.slug === 'sellingPrice')?.value || 0,
  );

  const currentStock = Number(product?.quantity || 0);
  const alertQuantity = Number(product?.alert_quantity || 0);
  const isLowStock = currentStock <= alertQuantity;

  const totalEvents = historyResponse?.total || dataSource.length;

  const latestMovement = dataSource?.[0]?.timestamp;

  const columns = [
    {
      title: 'Date & Time',
      dataIndex: 'timestamp',
      key: 'timestamp',
      width: 190,
      sorter: (a, b) => new Date(a.timestamp) - new Date(b.timestamp),
      render: (date) => (
        <Space direction="vertical" size={1}>
          <Text strong>{formatDate(date)}</Text>

          <Text className="movement-time" type="secondary">
            <ClockCircleOutlined />
            {date && dayjs(date).isValid() ? dayjs(date).format('hh:mm A') : '—'}
          </Text>
        </Space>
      ),
    },

    {
      title: 'Movement',
      dataIndex: 'action',
      key: 'action',
      width: 145,
      render: (action) => {
        const config = actionMap[action] || {
          label: action || 'Unknown',
          type: 'neutral',
        };

        const icon =
          config.type === 'in' ? (
            <ArrowDownOutlined />
          ) : config.type === 'out' ? (
            <ArrowUpOutlined />
          ) : null;

        return (
          <span className={`movement-cell ${config.type}`}>
            {icon}
            {config.label}
          </span>
        );
      },
    },

    {
      title: 'Stock Change',
      dataIndex: 'change',
      key: 'change',
      width: 135,
      align: 'center',
      sorter: (a, b) => Number(a.change || 0) - Number(b.change || 0),
      render: (change) => {
        const value = Number(change || 0);

        return (
          <span className={`change-value ${value >= 0 ? 'positive' : 'negative'}`}>
            {value >= 0 ? '+' : ''}
            {value}
          </span>
        );
      },
    },

    {
      title: 'Balance',
      dataIndex: 'quantityAfter',
      key: 'quantityAfter',
      width: 120,
      align: 'center',
      sorter: (a, b) => Number(a.quantityAfter || 0) - Number(b.quantityAfter || 0),
      render: (qty) => <span className="quantity-value">{Number(qty || 0)}</span>,
    },

    {
      title: 'Order',
      dataIndex: 'orderNo',
      key: 'orderNo',
      width: 165,
      render: (orderNo) =>
        orderNo ? <span className="order-code">{orderNo}</span> : <Text type="secondary">—</Text>,
    },

    {
      title: 'Updated By',
      dataIndex: 'userId',
      key: 'userId',
      width: 190,
      render: (userId) => {
        const name = userId ? userMap[userId] || 'Unknown User' : 'System';

        return (
          <div className="user-cell">
            <Avatar size={28} className="user-avatar">
              {getInitials(name)}
            </Avatar>

            <Text className="user-name" title={name}>
              {name}
            </Text>
          </div>
        );
      },
    },

    {
      title: 'Note',
      dataIndex: 'message',
      key: 'message',
      ellipsis: true,
      render: (message) =>
        message ? (
          <Text className="message-cell" ellipsis={{ tooltip: message }}>
            {message}
          </Text>
        ) : (
          <Text type="secondary">No note</Text>
        ),
    },
  ];

  if (productLoading || historyLoading) {
    return (
      <div className="page-wrapper">
        <div className="content">
          <div className="product-inventory-page">
            <Skeleton active paragraph={{ rows: 12 }} />
          </div>
        </div>
      </div>
    );
  }

  if (productError || historyError) {
    return (
      <div className="page-wrapper">
        <div className="content">
          <div className="product-inventory-page">
            <Alert
              type="error"
              showIcon
              message="Unable to load inventory"
              description="Please refresh the page or try again after checking the selected product."
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-wrapper">
      <div className="content">
        <div className="product-inventory-page">
          <PageHeader
            title="Product inventory"
            subtitle="Stock levels and movement history"
            extra={
              <Space wrap>
                <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)}>
                  Back
                </Button>
                <Button
                  type="primary"
                  onClick={() => navigate(`/inventory/${encodeURIComponent(id)}/references`)}
                >
                  References
                </Button>
              </Space>
            }
          />
          <Card size="small" className="mb-3">
            <div className="inventory-summary">
              {product?.images?.[0] && (
                <Image
                  width={88}
                  height={88}
                  src={product.images[0]}
                  alt={product.name || 'Product'}
                />
              )}
              <div className="inventory-identity">
                <Space wrap>
                  <Typography.Title level={5} className="mb-0">
                    {product?.name || '—'}
                  </Typography.Title>
                  <Badge
                    status={product?.status === 'active' ? 'success' : 'error'}
                    text={product?.status || 'Unknown'}
                  />
                  {product?.isFeatured && <Tag color="gold">Featured</Tag>}
                </Space>
                {product?.description && <div>{product.description}</div>}
                <Space wrap size={[16, 4]}>
                  <Text strong>{product?.product_code || 'No code'}</Text>
                  <Text type="secondary">Created {formatDate(product?.createdAt)}</Text>
                  <Text type="secondary">Updated {formatDate(product?.updatedAt)}</Text>
                </Space>
              </div>
              <Statistic
                title="Selling price"
                value={sellingPrice}
                prefix="₹"
                formatter={formatCurrency}
              />
              <div>
                <Statistic title="Current stock" value={currentStock} suffix="units" />
                <Text type={isLowStock ? 'danger' : 'success'}>
                  {isLowStock ? 'Reorder recommended' : 'Healthy'} · Alert at {alertQuantity}
                </Text>
              </div>
            </div>
          </Card>
          <Card size="small">
            <div className="inventory-history-heading">
              <Typography.Title level={5} className="mb-0">
                Stock movements ({totalEvents})
              </Typography.Title>
              {latestMovement && (
                <Text type="secondary">Latest movement {formatDateTime(latestMovement)}</Text>
              )}
            </div>
            <Table
              className="erp-list-table inventory-table"
              rowKey={(record, index) =>
                record.id || `${record.timestamp}-${record.action}-${index}`
              }
              columns={columns}
              dataSource={dataSource}
              bordered={false}
              size="middle"
              scroll={{ x: 1050 }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="No inventory movements recorded"
                  />
                ),
              }}
              pagination={{
                pageSize: 25,
                showSizeChanger: true,
                pageSizeOptions: ['25', '50', '100'],
                showTotal: (total) => `${total} movement${total === 1 ? '' : 's'}`,
              }}
            />
          </Card>
        </div>
      </div>
    </div>
  );
};

export default ProductInventoryPage;

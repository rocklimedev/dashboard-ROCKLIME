import { recordProps } from '../../components/Common/recordProps';
import Loader from '../../components/Common/Loader';
import './ProductInventoryPage.styles.css';
import './ProductReferencesPage.styles.css';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Statistic,
  Image,
  Input,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '../../components/Common/AppIcons.js';
import { useGetProductByIdQuery, useGetProductReferencesQuery } from '../../api/productApi';
import PageHeader from '../../components/Common/PageHeader';
import { productImage } from '../../components/Quotation/productSyncHelpers';

const labels = { quotation: 'Quotation', order: 'Order', po: 'Purchase Order', fgs: 'FGS' };
const money = (value) =>
  value == null
    ? '—'
    : `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (value) =>
  value && !Number.isNaN(Date.parse(value))
    ? new Date(value).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—';

export default function ProductReferencesPage() {
  const navigate = useNavigate();
  const { productId } = useParams();
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const {
    data: product,
    isLoading: loadingProduct,
    error: productError,
  } = useGetProductByIdQuery(productId);
  const { currentData: data, isFetching, error, refetch } = useGetProductReferencesQuery(productId);
  const references = (data?.references || []).filter(
    (r) => r.href && r.number && !/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i.test(r.number),
  );
  const typeLabels = {};
  for (const reference of references) {
    typeLabels[reference.type] ||= labels[reference.type] || reference.typeLabel || reference.type;
  }
  const activeTab = typeLabels[tab] ? tab : 'all';
  const rows = references.filter(
    (r) =>
      (activeTab === 'all' || r.type === activeTab) &&
      `${r.number} ${r.detail || ''} ${typeLabels[r.type]} ${r.party} ${r.status}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const counts = Object.fromEntries(
    Object.keys(typeLabels).map((key) => [key, references.filter((r) => r.type === key).length]),
  );
  const lineColumns = [
    { title: 'Product', dataIndex: 'name' },
    { title: 'Quantity', dataIndex: 'quantity' },
    { title: 'Unit price', dataIndex: 'price', render: money },
    {
      title: 'Discount',
      render: (_, p) => (p.discountType === 'percent' ? `${p.discount}%` : money(p.discount)),
    },
    { title: 'Tax', dataIndex: 'tax', render: (value) => value ?? '—' },
    { title: 'Line total', dataIndex: 'total', render: money },
    { title: 'Option', dataIndex: 'optionType', render: (value) => value || '—' },
    {
      title: 'Floor / room',
      render: (_, p) =>
        p.locations.length
          ? p.locations.map((l, index) => (
              <div key={index}>
                {[l.floorName, l.roomName].filter(Boolean).join(' / ') || 'Unassigned'} · Qty{' '}
                {l.assignedQuantity}
              </div>
            ))
          : '—',
    },
  ];
  return (
    <div className="page-wrapper">
      <div className="content">
        <div className="product-inventory-page product-references-page">
          <PageHeader
            title="Product references"
            subtitle="Where this product is used across your records"
            extra={
              <Space wrap>
                <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/inventory/list')}>
                  Inventory
                </Button>
                <Button onClick={() => navigate(`/product/${encodeURIComponent(productId)}`)}>
                  Product details
                </Button>
                <Button
                  type="primary"
                  onClick={() => navigate(`/product/${encodeURIComponent(productId)}/inventory`)}
                >
                  Stock history
                </Button>
              </Space>
            }
          />
          {loadingProduct && <Loader />}
          {productError && (
            <Alert
              className="mb-3"
              type="error"
              showIcon
              message="Could not load product details"
            />
          )}
          {product && (
            <Card size="small" className="mb-3">
              <div className="inventory-summary">
                {productImage(product) && (
                  <Image src={productImage(product)} alt={product.name} width={88} height={88} />
                )}
                <div className="inventory-identity">
                  <Typography.Title className="mb-0" level={5}>
                    {product.name}
                  </Typography.Title>
                  <Space wrap size={[16, 4]}>
                    <Typography.Text strong>{product.product_code || 'No code'}</Typography.Text>
                    <Typography.Text type="secondary">
                      Company code {product.meta?.['d11da9f9-3f2e-4536-8236-9671200cca4a'] || '—'}
                    </Typography.Text>
                  </Space>
                </div>
                <Statistic
                  title="References"
                  value={error ? '—' : references.length}
                  loading={isFetching && !data}
                />
                <Statistic title="Current stock" value={product.quantity ?? 0} suffix="units" />
              </div>
            </Card>
          )}
          <Card size="small">
            <div className="inventory-history-heading">
              <Typography.Title level={5} className="mb-0">
                Linked records
              </Typography.Title>
              <Button icon={<ReloadOutlined />} loading={isFetching} onClick={refetch}>
                Refresh references
              </Button>
            </div>
            {error && (
              <Alert
                className="mb-3"
                type="error"
                showIcon
                message="Could not load references. Use Refresh references to retry."
              />
            )}
            <Input
              className="references-search"
              prefix={<SearchOutlined />}
              placeholder="Search by record, type, customer, vendor, warehouse or status"
              allowClear
              value={search}

              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <Tabs
              activeKey={activeTab}
              onChange={(key) => {
                setTab(key);
                setPage(1);
              }}
              items={[
                { key: 'all', label: `All (${references.length})` },
                ...Object.entries(typeLabels).map(([key, label]) => ({
                  key,
                  label: `${label} (${counts[key]})`,
                })),
              ]}
            />
            <Table
              onRow={(record) => recordProps(() => navigate(record.href))}
              className="erp-list-table"
              size="middle"
              loading={isFetching}
              rowKey="key"
              dataSource={rows}
              scroll={{ x: 850 }}
              pagination={{
                current: page,
                onChange: setPage,
                defaultPageSize: 20,
                showSizeChanger: true,
                showTotal: (total) => `${total} references`,
              }}
              locale={{
                emptyText: error ? 'References unavailable' : 'No matching source records',
              }}
              columns={[
                {
                  title: 'Source record',
                  render: (_, r) => (
                    <div>
                      <Link to={r.href}>{r.number}</Link>
                      {r.detail && (
                        <div>
                          <Typography.Text type="secondary">{r.detail}</Typography.Text>
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  title: 'Type',
                  hidden: activeTab !== 'all',
                  render: (_, r) => typeLabels[r.type],
                },
                { title: 'Date', dataIndex: 'date', render: date },
                {
                  title: ['quotation', 'order'].includes(activeTab)
                    ? 'Customer'
                    : ['fgs', 'po'].includes(activeTab)
                      ? 'Vendor'
                      : activeTab === 'all'
                        ? 'Customer / vendor / warehouse'
                        : 'Warehouse',
                  hidden: !rows.some((r) => r.party && r.party !== '—'),
                  dataIndex: 'party',
                  render: (value) => value || '—',
                },
                {
                  title: 'Status',
                  hidden: !rows.some((r) => r.status && r.status !== '—'),
                  dataIndex: 'status',
                  render: (value) => (value ? <Tag>{value}</Tag> : '—'),
                },
                {
                  title:
                    activeTab === 'InventoryHistory'
                      ? 'Stock change'
                      : activeTab === 'StockCountLine'
                        ? 'Counted'
                        : 'Quantity',
                  dataIndex: 'quantity',
                  render: (value, r) => value ?? (r.type === 'StockCountLine' ? 'Pending' : '—'),
                },
              ].filter((column) => !column.hidden)}
              expandable={{
                rowExpandable: (r) => r.lines.length > 0,
                expandedRowRender: (r) => (
                  <Table
                    className="erp-list-table"
                    size="small"
                    pagination={false}
                    dataSource={r.lines.map((line, index) => ({ ...line, key: index }))}
                    columns={lineColumns}
                    scroll={{ x: 900 }}
                  />
                ),
              }}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}

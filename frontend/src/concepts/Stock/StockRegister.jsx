import { recordProps } from '../../components/Common/recordProps';
import ListToolbar from '../../components/Common/ListToolbar';
import ListPagination from '../../components/Common/ListPagination';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, DatePicker, Badge, Tabs, Space, Table, Typography } from 'antd';
import { DownloadOutlined } from '../../components/Common/AppIcons.js';
import dayjs from 'dayjs';
import { toast } from 'sonner';
import { useGetStockRegisterQuery } from '../../api/stockApi';
import { API_URL } from '../../store/config';
import { token } from '../../components/Quotation/quotationPdf';
import { fmtQty } from '../../components/Stock/stockLabels';
import './StockRegister.styles.css';

const date = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  timeZone: 'Asia/Kolkata',
});

export default function StockRegister({ warehouseId, onClearWarehouse, onOpen }) {
  const [month, setMonth] = useState(() => dayjs().startOf('month'));
  const [search, setSearch] = useState('');
  const [input, setInput] = useState('');
  const [direction, setDirection] = useState('all');
  const [sort, setSort] = useState('oldest');
  const [limit, setLimit] = useState(20);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);
  const [paging, setPaging] = useState({ warehouseId, page: 1 });
  const [exporting, setExporting] = useState(false);
  const page = paging.warehouseId === warehouseId ? paging.page : 1;
  const filters = {
    direction,
    sort,
    month: month.format('YYYY-MM'),
    ...(warehouseId && { warehouseId }),
    ...(search && { search }),
  };
  const {
    currentData: register,
    isFetching,
    error,
  } = useGetStockRegisterQuery({ ...filters, page, limit });
  const changePage = (value) => setPaging({ warehouseId, page: value });
  const download = async () => {
    setExporting(true);
    try {
      const query = new URLSearchParams(filters);
      const response = await fetch(`${API_URL}/stock/register/pdf?${query}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.message || 'Could not download the stock register');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `Stock-Register-${filters.month}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setExporting(false);
    }
  };
  const quantity = (value) => (value == null ? '' : fmtQty(value));
  return (
    <div className="card-body stock-register">
      <Tabs
        activeKey={direction}
        onChange={(key) => {
          setDirection(key);
          changePage(1);
        }}
        items={[
          ['all', 'All'],
          ['in', 'Stock in'],
          ['out', 'Stock out'],
        ].map(([key, label]) => ({
          key,
          label: (
            <span>
              {label}{' '}
              {register?.counts && (
                <Badge
                  count={register.counts[key]}
                  showZero
                  overflowCount={9999}
                  style={{ background: '#f0f0f0', color: '#595959' }}
                />
              )}
            </span>
          ),
        }))}
      />
      <ListToolbar
        search={{
          placeholder: 'Item, code, client or reference',
          value: input,
          onChange: (e) => {
            setInput(e.target.value);
            changePage(1);
          },
        }}
        filters={[
          {
            key: 'month',
            type: 'custom',
            content: (
              <DatePicker
                aria-label="Register month"
                picker="month"
                allowClear={false}
                value={month}
                format="MMMM YYYY"
                onChange={(value) => {
                  if (value) setMonth(value);
                  changePage(1);
                }}
              />
            ),
          },
          {
            key: 'sort',
            props: {
              value: sort,
              onChange: (value) => {
                setSort(value);
                changePage(1);
              },
              options: [
                { value: 'oldest', label: 'Oldest first' },
                { value: 'newest', label: 'Newest first' },
              ],
            },
          },
        ]}
        onClear={() => {
          setMonth(dayjs().startOf('month'));
          setInput('');
          setSearch('');
          setDirection('all');
          setSort('oldest');
          onClearWarehouse();
          changePage(1);
        }}
        exportTitle="Stock Register"
        exportOptions={{ excel: true, pdf: false }}
        exportData={register?.data.map((r) => ({
          Date: date.format(new Date(r.createdAt)),
          Entry: r.entryNo,
          Item: r.productName,
          Code: r.productCode,
          Godown: r.warehouse,
          'Qty out': r.qtyOut,
          'Qty in': r.qtyIn,
          Client: r.client,
          Brand: r.brand,
          'Order reference': r.orderRef,
          'Handled by': r.handledBy,
        }))}
        actions={
          <>
            <Button
              icon={<DownloadOutlined />}
              disabled={input.trim() !== search}
              loading={exporting}
              onClick={download}
            >
              Download PDF
            </Button>
            <Link to="/inventory/list?tab=movements">Movement audit</Link>
          </>
        }
      />
      {error && (
        <Alert
          type="error"
          showIcon
          message={error?.data?.message || 'Could not load the stock register'}
        />
      )}
      {register && (
        <Space wrap size={12} className="stock-register-summary">
          <strong>{register.location}</strong>
          <Typography.Text type="secondary">{register.month}</Typography.Text>
          <Typography.Text type="secondary">Sheet {register.sheetNo}</Typography.Text>
        </Space>
      )}
      <Table
        onRow={(record) => recordProps(() => onOpen(record.productId))}
        className="erp-list-table"
        rowKey="id"
        size="middle"
        loading={isFetching}
        dataSource={register?.data || []}
        scroll={{ x: 1250 }}
        locale={{ emptyText: 'No stock entries for these filters' }}
        pagination={false}
        columns={[
          {
            title: 'Date',
            dataIndex: 'createdAt',
            width: 90,
            render: (value) => date.format(new Date(value)),
          },
          { title: 'Entry no.', dataIndex: 'entryNo', width: 117 },
          {
            title: 'Item description',
            dataIndex: 'productName',
            render: (value, row) => (
              <Space direction="vertical" size={0}>
                <Button
                  type="link"
                  className="stock-register-item"
                  onClick={() => onOpen(row.productId)}
                >
                  {value || 'Product unavailable'}
                </Button>
                {!warehouseId && row.warehouse && (
                  <Typography.Text type="secondary">{row.warehouse}</Typography.Text>
                )}
              </Space>
            ),
          },
          { title: 'Code', dataIndex: 'productCode', width: 110 },
          { title: 'Qty out', dataIndex: 'qtyOut', width: 80, align: 'right', render: quantity },
          { title: 'Qty in', dataIndex: 'qtyIn', width: 80, align: 'right', render: quantity },
          { title: 'Client', dataIndex: 'client', width: 125 },
          { title: 'Brand', dataIndex: 'brand', width: 100 },
          {
            title: 'Order ref. ID',
            dataIndex: 'orderRef',
            width: 125,
            render: (value, row) =>
              row.orderId ? <Link to={`/order/${row.orderId}`}>{value}</Link> : value,
          },
          { title: 'Issued / received by', dataIndex: 'handledBy', width: 145 },
        ]}
      />
      <ListPagination
        current={page}
        pageSize={limit}
        total={register?.pagination.total || 0}
        itemLabel="entries"
        showSizeChanger
        onChange={(next, size) => {
          changePage(next);
          setLimit(size);
        }}
      />
    </div>
  );
}

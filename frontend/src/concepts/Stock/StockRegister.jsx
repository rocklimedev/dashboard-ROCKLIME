import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, DatePicker, Descriptions, Input, Space, Table, Typography } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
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

export default function StockRegister({ warehouseId, onOpen }) {
  const [month, setMonth] = useState(() => dayjs().startOf('month'));
  const [search, setSearch] = useState('');
  const [paging, setPaging] = useState({ warehouseId, page: 1 });
  const [exporting, setExporting] = useState(false);
  const page = paging.warehouseId === warehouseId ? paging.page : 1;
  const filters = {
    month: month.format('YYYY-MM'),
    ...(warehouseId && { warehouseId }),
    ...(search && { search }),
  };
  const {
    currentData: register,
    isFetching,
    error,
  } = useGetStockRegisterQuery({ ...filters, page });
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
    <div className="stock-register">
      <Space className="stock-register-toolbar" wrap>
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
        <Input.Search
          aria-label="Search the stock register"
          placeholder="Item, code, client or reference"
          allowClear
          onSearch={(value) => {
            setSearch(value.trim());
            changePage(1);
          }}
        />
        <Button icon={<DownloadOutlined />} loading={exporting} onClick={download}>
          Download PDF
        </Button>
        <Link to="/inventory/list?tab=movements">Movement audit</Link>
      </Space>
      {error && (
        <Alert
          type="error"
          showIcon
          message={error?.data?.message || 'Could not load the stock register'}
        />
      )}
      {register && (
        <Descriptions
          className="stock-register-summary"
          size="small"
          layout="vertical"
          column={{ xs: 1, sm: 2, md: 4 }}
          items={[
            { key: 'location', label: 'Store / location', children: register.location },
            { key: 'month', label: 'Month', children: register.month },
            { key: 'sheet', label: 'Sheet no.', children: register.sheetNo },
          ]}
        />
      )}
      <Table
        rowKey="id"
        size="small"
        loading={isFetching}
        dataSource={register?.data || []}
        scroll={{ x: 1120 }}
        locale={{ emptyText: 'No stock entries for these filters' }}
        pagination={{
          current: page,
          pageSize: 50,
          total: register?.pagination.total || 0,
          showSizeChanger: false,
          onChange: changePage,
        }}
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
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Alert, Button, Card, DatePicker, Space, Table, Typography } from 'antd';
import { DownloadOutlined, FilePdfOutlined } from '../../components/Common/AppIcons.js';
import dayjs from 'dayjs';
import { toast } from 'sonner';
import { useGetPrintableRowsQuery } from '../../api/dashboardApi';
import { generateExcel } from '../../utils/helpers';
import { date } from './printableReports';
import InventoryReportActions from '../../components/Reports/InventoryReportActions';

const quickRanges = [
  { label: 'Today', value: () => [dayjs(), dayjs()] },
  { label: 'Yesterday', value: () => [dayjs().subtract(1, 'day'), dayjs().subtract(1, 'day')] },
  ...[7, 30].map((n) => ({
    label: 'Last ' + n + ' days',
    value: () => [dayjs().subtract(n - 1, 'day'), dayjs()],
  })),
  ...[3, 6].map((n) => ({
    label: 'Last ' + n + ' months',
    value: () => [dayjs().subtract(n, 'month'), dayjs()],
  })),
];

export default function PrintableReport({ report, presets }) {
  const [range, setRange] = useState(null);
  const [generating, setGenerating] = useState(false);
  const { currentData, isFetching, error, refetch } = useGetPrintableRowsQuery(report.key);
  const records = useMemo(() => {
    if (!currentData || error) return [];
    if (!range) return currentData;
    const from = range[0].startOf('day');
    const to = range[1].endOf('day');
    return currentData.filter((record) => {
      const value = record[report.dateField];
      return value && dayjs(value) >= from && dayjs(value) <= to;
    });
  }, [currentData, error, range, report]);
  const rows = useMemo(() => records.map(report.project), [records, report]);
  const tableRows = useMemo(() => rows.map((row, key) => ({ ...row, key })), [rows]);
  const columns = Object.keys(rows[0] || {}).map((title) => ({
    title,
    dataIndex: title,
    key: title,
    align: ['Amount', 'Quantity'].includes(title) ? 'right' : 'left',
    render: (value) => (title === 'Amount' ? '₹' + value.toLocaleString('en-IN') : (value ?? '—')),
  }));
  const disabled = !rows.length || isFetching || generating;
  const download = async (pdf) => {
    setGenerating(true);
    try {
      if (pdf)
        await report.pdf(
          records,
          range ? date(range[0]) : undefined,
          range ? date(range[1]) : undefined,
        );
      else generateExcel(rows, report.title);
    } catch {
      toast.error('Could not generate the report. Please try again.');
    } finally {
      setGenerating(false);
    }
  };
  return (
    <Card
      className="command-report"
      title={report.title}
      extra={
        <Space wrap>
          <Button
            icon={<FilePdfOutlined />}
            loading={generating}
            disabled={disabled}
            onClick={() => download(true)}
          >
            Generate PDF
          </Button>
          <Button icon={<DownloadOutlined />} disabled={disabled} onClick={() => download(false)}>
            Excel
          </Button>
        </Space>
      }
    >
      {report.dateField && (
        <Space wrap className="mb-3">
          {report.key === 'stock' && <Typography.Text>Product creation date</Typography.Text>}
          <DatePicker.RangePicker
            value={range}
            onChange={setRange}
            format="D MMM YYYY"
            presets={quickRanges}
          />
          <Button size="small" onClick={() => setRange(null)}>
            All time
          </Button>
          {presets.map((p) => (
            <Button key={p.label} size="small" onClick={() => setRange(p.value())}>
              {p.label}
            </Button>
          ))}
        </Space>
      )}
      {error ? (
        <Alert
          showIcon
          type="error"
          message={error.data?.message || 'Could not load the complete report.'}
          action={<Button onClick={refetch}>Retry</Button>}
        />
      ) : (
        <>
          {report.key === 'stock' && (
            <InventoryReportActions products={records} loading={isFetching} />
          )}
          <Table
            className="erp-list-table"
            size="small"
            rowKey="key"
            columns={columns}
            dataSource={tableRows}
            loading={isFetching}
            scroll={{ x: 'max-content' }}
            pagination={{
              pageSize: 50,
              showSizeChanger: false,
              showTotal: (total) => total + ' records',
            }}
            locale={{ emptyText: 'No records for this period' }}
          />
        </>
      )}
    </Card>
  );
}

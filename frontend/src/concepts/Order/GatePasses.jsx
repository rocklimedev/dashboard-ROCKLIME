import './GatePasses.styles.css';
import GatePassLayout from './GatePassLayout';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Input,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from 'antd';
import { PrinterOutlined, PaperClipOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useGetGatePassQuery, useGetGatePassesQuery } from '../../api/orderApi';
import useCan from '../../utils/useCan';
import ServerPdfFrame from '../../components/Common/ServerPdfFrame';
import DocumentDealLink from '../CRM/DocumentDealLink';

const { Text } = Typography;
const { RangePicker } = DatePicker;
const listPath = '/orders/gate-passes';
const passPath = (pass) => `${listPath}/${pass.source === 'manual' ? 'manual-' : ''}${pass.id}`;
const empty = '—';
const typeLabel = (type) => (type === 'RETURNABLE' ? 'Returnable' : 'Non-returnable');
const displayDate = (value, format = 'D MMM YYYY') =>
  value && dayjs(value).isValid() ? dayjs(value).format(format) : empty;

const itemColumns = [
  { title: '#', width: 52, render: (_, row) => row.number },
  { title: 'Item description', dataIndex: 'name' },
  { title: 'Code', dataIndex: 'code', width: 130, render: (value) => value || empty },
  { title: 'Qty', dataIndex: 'quantity', width: 75, align: 'right' },
  { title: 'Unit', dataIndex: 'unit', width: 75 },
  { title: 'Remarks', dataIndex: 'remarks', render: (value) => value || empty },
];

function GatePassDetails({ pass }) {
  const movement = [
    ['Issued to', pass.issuedTo],
    ['Company / site', pass.destination],
    ['Contact', pass.contact],
    ['Reference', pass.reference],
    ['Date & time out', displayDate(pass.timeOut, 'D MMM YYYY, h:mm a')],
    ['Expected return', displayDate(pass.expectedReturn)],
    ['Vehicle no.', pass.vehicleNo],
    ['Driver / carrier', pass.driverCarrier],
    ['Purpose', pass.purpose],
    ['Authorised by', pass.authorisedBy],
    ['Department / store', pass.department],
    ['Actual return date', displayDate(pass.actualReturn)],
    ['Received by', pass.receivedBy],
    ['LR / tracking no.', pass.lrNumber],
    ['E-way bill no.', pass.ewayBillNo],
    ['Invoice no.', pass.invoiceNo],
    ['Delivered at', displayDate(pass.deliveredAt, 'D MMM YYYY, h:mm a')],
  ];
  return (
    <div className="gate-pass-detail">
      <Descriptions
        title="Movement details"
        size="small"
        bordered
        column={{ xs: 1, sm: 2, lg: 4 }}
        items={movement.map(([label, value]) => ({ key: label, label, children: value || empty }))}
      />
      {pass.remarks && (
        <p className="gate-pass-remarks">
          <Text>{pass.remarks}</Text>
        </p>
      )}
      <Table
        className="gate-pass-items"
        title={() => <Text strong>Items leaving premises</Text>}
        size="small"
        rowKey="number"
        dataSource={(pass.items || []).map((item, index) => ({ ...item, number: index + 1 }))}
        columns={itemColumns}
        pagination={false}
        scroll={{ x: 650 }}
        locale={{ emptyText: 'No items recorded' }}
      />
    </div>
  );
}

function PassStatus({ pass }) {
  if (pass.status === 'RETURNED') return <Tag color="green">Returned</Tag>;
  if (pass.deliveredAt || pass.status === 'DELIVERED') return <Tag color="green">Delivered</Tag>;
  if (pass.source === 'manual') return <Tag color="blue">Issued</Tag>;
  return <Tag color="blue">On the road</Tag>;
}

function PrintActions({ pass }) {
  return (
    <Space wrap>
      <Button icon={<PrinterOutlined />} href={pass.printLink} target="_blank" rel="noreferrer">
        Print PDF
      </Button>
      {pass.uploaded && (
        <Button icon={<PaperClipOutlined />} href={pass.uploaded} target="_blank" rel="noreferrer">
          Uploaded pass
        </Button>
      )}
    </Space>
  );
}

export function GatePassPage() {
  const { id } = useParams();
  const can = useCan();
  const { currentData: pass, isFetching, error } = useGetGatePassQuery(id);
  return (
    <GatePassLayout
      title={pass?.gpNo || 'Gate pass details'}
      actions={
        <Space wrap>
          <Link to={listPath}>Back to gate passes</Link>
          {pass?.source === 'manual' && can('orders', 'edit') && (
            <Link to={`${passPath(pass)}/edit`}>
              <Button type="primary">Edit pass</Button>
            </Link>
          )}
          {pass && <PrintActions pass={pass} />}
        </Space>
      }
    >
      {error && (
        <Alert
          type="error"
          showIcon
          message={error.data?.message || 'Could not load the gate pass'}
        />
      )}
      {!pass && isFetching && <Spin />}
      {pass && (
        <>
          <Space wrap className="gate-pass-document-meta">
            <Tag>{pass.source === 'manual' ? 'Manual pass' : 'Dispatch pass'}</Tag>
            <Tag>{typeLabel(pass.type)}</Tag>
            <PassStatus pass={pass} />
            {pass.source === 'dispatch' && <DocumentDealLink type="dispatch" documentId={pass.id} />}
            <Text>{pass.totalQuantity} total quantity</Text>
            {pass.orderId && <Link to={`/order/${pass.orderId}`}>View order</Link>}
            {!pass.orderId && pass.quotationId && (
              <Link to={`/quotation/${pass.quotationId}`}>View quotation</Link>
            )}
          </Space>
          <ServerPdfFrame
            key={id}
            path={`/order/gate-passes/${encodeURIComponent(id)}/pdf`}
            title={`Gate pass ${pass.gpNo}`}
          />
        </>
      )}
    </GatePassLayout>
  );
}

export default function GatePasses() {
  const can = useCan();
  const [search, setSearch] = useState('');
  const [range, setRange] = useState([dayjs().subtract(30, 'day'), dayjs()]);
  const [page, setPage] = useState(1);
  const { data, isFetching, error } = useGetGatePassesQuery({
    search,
    from: range?.[0]?.format('YYYY-MM-DD'),
    to: range?.[1]?.format('YYYY-MM-DD'),
    page,
    limit: 50,
  });

  return (
    <GatePassLayout
      title="Gate passes"
      subtitle="View, create, and print gate passes for material leaving the premises."
      actions={
        <Space wrap>
          {can('orders', 'write') && (
            <Link to={`${listPath}/new`}>
              <Button type="primary">New gate pass</Button>
            </Link>
          )}
          <Input.Search
            className="fv2-gatepasses-eb17ac99a3"
            placeholder="Gate pass, reference, customer, vehicle"
            allowClear
            onSearch={(v) => {
              setSearch(v);
              setPage(1);
            }}
          />
          <RangePicker
            value={range}
            onChange={(v) => {
              setRange(v);
              setPage(1);
            }}
            format="D MMM YYYY"
          />
        </Space>
      }
    >
      {error && (
        <Alert
          type="error"
          showIcon
          message={error.data?.message || 'Could not load gate passes'}
        />
      )}
      <Card>
        <Table
          rowKey={passPath}
          loading={isFetching}
          dataSource={data?.data || []}
          pagination={{
            current: page,
            pageSize: 50,
            total: data?.total || 0,
            onChange: setPage,
            showSizeChanger: false,
          }}
          scroll={{ x: 1170 }}
          expandable={{ expandedRowRender: (pass) => <GatePassDetails pass={pass} /> }}
          columns={[
            {
              title: 'Gate pass',
              dataIndex: 'gpNo',
              render: (v, row) => <Link to={passPath(row)}>{v}</Link>,
            },
            {
              title: 'Date & time out',
              render: (_, r) => displayDate(r.timeOut, 'D MMM, h:mm a'),
              width: 145,
            },
            { title: 'Type', dataIndex: 'type', render: (value) => typeLabel(value) },
            {
              title: 'Reference',
              dataIndex: 'reference',
              render: (value, row) => {
                if (row.orderId) return <Link to={`/order/${row.orderId}`}>{value}</Link>;
                if (row.quotationId)
                  return <Link to={`/quotation/${row.quotationId}`}>{value}</Link>;
                return value || empty;
              },
            },
            { title: 'Issued to', dataIndex: 'issuedTo', ellipsis: true },
            { title: 'Company / site', dataIndex: 'destination', ellipsis: true },
            {
              title: 'Vehicle no.',
              dataIndex: 'vehicleNo',
              render: (value) => value || empty,
            },
            { title: 'Pieces', dataIndex: 'totalQuantity', align: 'right', width: 80 },
            {
              title: 'Status',
              width: 110,
              render: (_, pass) => <PassStatus pass={pass} />,
            },
            {
              title: '',
              width: 170,
              render: (_, r) => (
                <Space size={4}>
                  <Link to={passPath(r)}>View</Link>
                  <Button
                    size="small"
                    icon={<PrinterOutlined />}
                    href={r.printLink}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Print
                  </Button>
                  {r.uploaded && (
                    <Button
                      size="small"
                      type="text"
                      icon={<PaperClipOutlined />}
                      href={r.uploaded}
                      target="_blank"
                      rel="noreferrer"
                      title="Uploaded gate pass"
                    />
                  )}
                </Space>
              ),
            },
          ]}
        />
      </Card>
    </GatePassLayout>
  );
}

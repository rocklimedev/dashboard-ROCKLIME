import { recordProps } from '../../components/Common/recordProps';
import './GatePasses.styles.css';
import GatePassLayout from './GatePassLayout';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Dropdown,
  Modal,
  Input,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  MoreOutlined,
  PrinterOutlined,
  PaperClipOutlined,
} from '../../components/Common/AppIcons.js';
import dayjs from 'dayjs';
import { toast } from 'sonner';
import { downloadQuotationPdf } from '../../components/Quotation/quotationPdf';
import {
  useDeleteGatePassMutation,
  useGetGatePassQuery,
  useGetGatePassesQuery,
} from '../../api/orderApi';
import useCan from '../../utils/useCan';
import ServerPdfFrame from '../../components/Common/ServerPdfFrame';
import DocumentDealLink from '../CRM/DocumentDealLink';

const { Text } = Typography;
const { RangePicker } = DatePicker;
const listPath = '/orders/gate-passes';
const passId = (pass) => (pass.source === 'manual' ? 'manual-' + pass.id : pass.id);
const passPath = (pass) => listPath + '/' + passId(pass);
const empty = '—';
const typeLabel = (type) => (type === 'RETURNABLE' ? 'Returnable' : 'Non-returnable');
const displayDate = (value, format = 'D MMM YYYY') =>
  value && dayjs(value).isValid() ? dayjs(value).format(format) : empty;

function GatePassActions({ pass, onDeleted }) {
  const can = useCan();
  const [remove, { isLoading }] = useDeleteGatePassMutation();
  const path = passPath(pass);
  const download = async () => {
    try {
      await downloadQuotationPdf(passId(pass), {
        resourcePath: '/order/gate-passes/' + encodeURIComponent(passId(pass)),
        documentLabel: pass.gpNo,
      });
    } catch (err) {
      toast.error(err.message || 'Could not download the gate pass');
    }
  };
  const confirmDelete = () =>
    Modal.confirm({
      title: 'Delete gate pass ' + pass.gpNo + '?',
      content: 'The order, dispatch and stock records will stay unchanged.',
      okText: 'Delete',
      okButtonProps: { danger: true },
      async onOk() {
        try {
          await remove(passId(pass)).unwrap();
          toast.success('Gate pass deleted');
          onDeleted();
        } catch (err) {
          toast.error(err.data?.message || 'Could not delete the gate pass');
        }
      },
    });
  const items = [
    { key: 'download', icon: <DownloadOutlined />, label: 'Download PDF', onClick: download },
    {
      key: 'print',
      icon: <PrinterOutlined />,
      label: (
        <a href={pass.printLink} target="_blank" rel="noreferrer">
          Print
        </a>
      ),
    },
    pass.uploaded && {
      key: 'uploaded',
      icon: <PaperClipOutlined />,
      label: (
        <a href={pass.uploaded} target="_blank" rel="noreferrer">
          Uploaded pass
        </a>
      ),
    },
    can('orders', 'delete') && {
      key: 'delete',
      danger: true,
      icon: <DeleteOutlined />,
      label: 'Delete',
      onClick: confirmDelete,
    },
  ].filter(Boolean);
  return (
    <Space size={4}>
      {can('orders', 'edit') && (
        <Link to={path + '/edit'} aria-label={'Edit ' + pass.gpNo} title="Edit">
          <EditOutlined />
        </Link>
      )}
      <Dropdown menu={{ items }} trigger={['click']} placement="bottomRight">
        <Button
          type="text"
          loading={isLoading}
          icon={<MoreOutlined />}
          aria-label={'More actions for ' + pass.gpNo}
        />
      </Dropdown>
    </Space>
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
          {pass && can('orders', 'edit') && (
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
            {pass.source === 'dispatch' && (
              <DocumentDealLink type="dispatch" documentId={pass.id} />
            )}
            <Text>{pass.totalQuantity} total quantity</Text>
            {pass.orderId && <Link to={`/order/${pass.orderId}`}>View order</Link>}
            {pass.dispatchId && (
              <Link to={`/dispatch/${pass.dispatchId}`}>Dispatch #{pass.dispatchNumber}</Link>
            )}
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
  const navigate = useNavigate();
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
      onAdd={can('orders', 'write') ? () => navigate(listPath + '/new') : undefined}
      addLabel="+ New gate pass"
    >
      <Space wrap className="mb-3">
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
      {error && (
        <Alert
          type="error"
          showIcon
          message={error.data?.message || 'Could not load gate passes'}
        />
      )}
      <Card>
        <Table
          onRow={(record) => recordProps(() => navigate(passPath(record)))}
          className="erp-list-table"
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
          columns={[
            {
              title: 'Gate pass',
              dataIndex: 'gpNo',
              render: (v, row) => <Link to={passPath(row)}>{v}</Link>,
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

            {
              title: 'Status',
              width: 110,
              render: (_, pass) => <PassStatus pass={pass} />,
            },
            {
              title: 'Actions',
              width: 100,
              fixed: 'right',
              render: (_, pass) => (
                <GatePassActions
                  pass={pass}
                  onDeleted={() => {
                    if (page > 1 && data?.data?.length === 1) setPage(page - 1);
                  }}
                />
              ),
            },
          ]}
        />
      </Card>
    </GatePassLayout>
  );
}

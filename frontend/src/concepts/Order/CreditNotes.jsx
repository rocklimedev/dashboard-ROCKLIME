import { recordProps } from '../../components/Common/recordProps';
import { useState, useEffect } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Radio,
  Result,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  Upload,
} from 'antd';
import { PlusOutlined, UploadOutlined } from '../../components/Common/AppIcons.js';
import { toast } from 'sonner';
import dayjs from 'dayjs';
import { orderApi } from '../../api/orderApi';
import useCan from '../../utils/useCan';
import DocumentDealLink from '../CRM/DocumentDealLink';
import './CreditNotes.styles.css';

const root = '/orders/credit-notes';
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (value) => currency.format(Number(value));
const date = (value) => (value ? dayjs(value).format('DD MMM YYYY') : '—');
const status = (value) => (
  <Tag color={{ ISSUED: 'blue', RECEIVED: 'green', CANCELED: 'red' }[value]}>{value}</Tag>
);
function useSearch(value) {
  const [term, setTerm] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(value.trim()), 300);
    return () => clearTimeout(timer);
  }, [value]);
  return term;
}
function Failure({ error, retry }) {
  return (
    <Alert
      type="error"
      showIcon
      message={error?.data?.message || 'Could not load credit note data'}
      action={<Button onClick={retry}>Retry</Button>}
    />
  );
}
function FileLink({ url }) {
  return /^https?:\/\//i.test(url) ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      Open document
    </a>
  ) : (
    <Typography.Text type="secondary">No document</Typography.Text>
  );
}
function Invoices({ rows = [] }) {
  return rows.length ? (
    <Space wrap>
      {rows.map((r) => (
        <Link key={r.id} to={'/order/invoices/' + r.id}>
          {r.invoiceNo} · {r.status}
        </Link>
      ))}
    </Space>
  ) : (
    '—'
  );
}
function Register() {
  const navigate = useNavigate();
  const can = useCan();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState();
  const [page, setPage] = useState(1);
  const search = useSearch(query);
  const {
    currentData: data,
    isFetching,
    error,
    refetch,
  } = orderApi.useCreditNoteRegisterQuery({ page, search, status: filter });
  return (
    <>
      <div className="cn-bar">
        <div>
          <Typography.Title level={3}>Credit notes</Typography.Title>
          <Typography.Text type="secondary">
            Review customer returns and their supporting documents.
          </Typography.Text>
        </div>
        {can('orders', 'write') && (
          <Space wrap>
            <Link to={root + '/new?mode=upload'}>
              <Button icon={<UploadOutlined />}>Upload credit note</Button>
            </Link>
            <Link to={root + '/new'}>
              <Button type="primary" icon={<PlusOutlined />}>
                New credit note
              </Button>
            </Link>
          </Space>
        )}
      </div>
      <Card>
        <div className="cn-bar">
          <Space wrap>
            <Input
              allowClear
              aria-label="Search credit notes"
              placeholder="Note number, order or customer"
              style={{ width: 270 }}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
            <Select
              allowClear
              aria-label="Credit note status"
              placeholder="All statuses"
              style={{ width: 150 }}
              options={['DRAFT', 'ISSUED', 'RECEIVED', 'CANCELED'].map((value) => ({
                value,
                label: value,
              }))}
              value={filter}
              onChange={(v) => {
                setFilter(v);
                setPage(1);
              }}
            />
          </Space>
          {data && (
            <Typography.Text>
              {data.total} notes · Issued and received <strong>{money(data.amount)}</strong>
            </Typography.Text>
          )}
        </div>
        {error ? (
          <Failure error={error} retry={refetch} />
        ) : (
          <Table
            onRow={(record) => recordProps(() => navigate(root + '/' + record.id))}
            className="erp-list-table"
            rowKey="id"
            scroll={{ x: 980 }}
            loading={isFetching}
            dataSource={data?.rows}
            pagination={{
              current: page,
              total: Number(data?.total || 0),
              pageSize: 25,
              onChange: setPage,
              showSizeChanger: false,
            }}
            locale={{ emptyText: 'No credit notes found' }}
            columns={[
              {
                title: 'Credit note',
                render: (_, r) => <Link to={root + '/' + r.id}>{r.creditNoteNumber || r.id}</Link>,
              },
              { title: 'Date', dataIndex: 'creditNoteDate', render: date },
              { title: 'Customer', render: (_, r) => r.customerName || r.companyName || '—' },
              {
                title: 'Order',
                render: (_, r) => <Link to={'/order/' + r.orderId}>{r.orderNo}</Link>,
              },
              {
                title: 'Qty',
                dataIndex: 'totalQuantity',
                align: 'right',
                render: (v) => Number(v),
              },
              { title: 'Credit', dataIndex: 'totalAmount', align: 'right', render: money },
              { title: 'Status', dataIndex: 'status', render: status },
              { title: 'File', render: (_, r) => <FileLink url={r.creditNoteLink} /> },
            ]}
          />
        )}
      </Card>
    </>
  );
}
function Attach({ file, setFile }) {
  return (
    <Upload
      accept=".pdf,.png,.jpg,.jpeg"
      maxCount={1}
      fileList={file ? [file] : []}
      beforeUpload={(f) => {
        if (!/\.(pdf|png|jpe?g)$/i.test(f.name) || !f.size || f.size > 5242880) {
          toast.error('Choose a PDF, PNG or JPEG up to 5 MB');
          return Upload.LIST_IGNORE;
        }
        setFile(f);
        return false;
      }}
      onRemove={() => setFile(null)}
    >
      <Button icon={<UploadOutlined />}>Choose PDF or image</Button>
    </Upload>
  );
}
function Details({ id }) {
  const can = useCan();
  const { currentData: data, error, refetch } = orderApi.useCreditNoteDetailsQuery(id);
  const [upload, u] = orderApi.useUploadCreditNoteDocumentMutation();
  const [cancel, c] = orderApi.useCancelOrderCreditNoteMutation();
  const [file, setFile] = useState(null);
  if (error) return <Failure error={error} retry={refetch} />;
  const n = data?.creditNote;
  if (!n) return <Spin />;
  const order = n.order;
  const customer = order?.customer;
  async function act(replace) {
    const args = { orderId: n.orderId, creditNoteId: id };
    try {
      if (replace) {
        const formData = new FormData();
        formData.append('file', file);
        await upload({ ...args, formData }).unwrap();
        setFile(null);
      } else await cancel(args).unwrap();
      toast.success(replace ? 'Document saved' : 'Credit note canceled');
    } catch (e) {
      toast.error(e.data?.message || 'Could not update credit note');
    }
  }
  return (
    <>
      <div className="cn-bar">
        <div>
          <Typography.Title level={3}>{n.creditNoteNumber || 'Credit note'}</Typography.Title>
          <Space>
            {status(n.status)}
            {date(n.creditNoteDate)}
          </Space>
        </div>
        <Typography.Title level={3}>{money(n.totalAmount)}</Typography.Title>
      </div>
      <Card>
        <Descriptions column={{ xs: 1, sm: 2, lg: 3 }}>
          <Descriptions.Item label="Order">
            <Link to={'/order/' + n.orderId}>{n.orderNo}</Link>
          </Descriptions.Item>
          <Descriptions.Item label="Customer">{customer?.name || '—'}</Descriptions.Item>
          <Descriptions.Item label="Phone">{customer?.mobileNumber || '—'}</Descriptions.Item>
          <Descriptions.Item label="Order invoices">
            <Invoices rows={data.invoices} />
          </Descriptions.Item>
          <Descriptions.Item label="Returned quantity">{Number(n.totalQuantity)}</Descriptions.Item>
          <Descriptions.Item label="Reason">{n.reason || '—'}</Descriptions.Item>
          <Descriptions.Item label="Remarks" span={3}>
            {n.remarks || '—'}
          </Descriptions.Item>
        </Descriptions>
        <DocumentDealLink type="order" documentId={n.orderId} customerId={order?.createdFor} />
      </Card>
      <Card title="Returned products">
        <Table
          rowKey="id"
          dataSource={n.items}
          pagination={false}
          scroll={{ x: 720 }}
          columns={[
            { title: 'Code', dataIndex: 'productCode' },
            { title: 'Product', dataIndex: 'name' },
            { title: 'Qty', dataIndex: 'quantity', align: 'right', render: (v) => Number(v) },
            { title: 'Rate', dataIndex: 'price', align: 'right', render: money },
            {
              title: 'Discount',
              align: 'right',
              render: (_, r) =>
                r.discountType === 'fixed' ? money(r.discount) : Number(r.discount) + '%',
            },
            { title: 'Credit', dataIndex: 'total', align: 'right', render: money },
          ]}
        />
      </Card>
      <Card title="Credit note document">
        <Space direction="vertical">
          <FileLink url={n.creditNoteLink} />
          {n.status !== 'CANCELED' && can('orders', 'write') && (
            <>
              <Typography.Text type="secondary">
                Replacing the document leaves stock and credit amounts unchanged.
              </Typography.Text>
              <Space wrap>
                <Attach file={file} setFile={setFile} />
                <Button
                  disabled={!file || c.isLoading}
                  loading={u.isLoading}
                  onClick={() => act(true)}
                >
                  {n.creditNoteLink ? 'Replace document' : 'Save document'}
                </Button>
              </Space>
            </>
          )}
        </Space>
      </Card>
      {n.status !== 'CANCELED' && can('orders', 'delete') && (
        <div>
          <Popconfirm
            title="Cancel this credit note?"
            description="This reverses the stock returned by this note."
            okText="Cancel note"
            cancelText="Keep note"
            onConfirm={() => act(false)}
          >
            <Button danger disabled={u.isLoading} loading={c.isLoading}>
              Cancel credit note
            </Button>
          </Popconfirm>
        </div>
      )}
    </>
  );
}
function NewNote() {
  const [params] = useSearchParams();
  const [orderId, setOrderId] = useState(params.get('orderId') || undefined);
  const [text, setText] = useState('');
  const search = useSearch(text);
  const sources = orderApi.useCreditNoteSourcesQuery({ search, limit: 50 });
  const source = orderApi.useCreditNoteSourceQuery(orderId, {
    skip: !orderId,
    refetchOnMountOrArgChange: true,
  });
  const order = source.currentData?.order;
  return (
    <>
      <Typography.Title level={3}>
        {params.get('mode') === 'upload' ? 'Upload credit note' : 'New credit note'}
      </Typography.Title>
      <Card title="Sales order">
        <Select
          style={{ width: '100%' }}
          aria-label="Select sales order"
          showSearch
          allowClear
          filterOption={false}
          onSearch={setText}
          onChange={setOrderId}
          value={orderId}
          loading={sources.isFetching}
          placeholder="Search dispatched orders by number or customer"
          options={(sources.currentData?.rows || []).map((r) => ({
            value: r.id,
            label: [r.orderNo, r.customerName || r.companyName, r.status]
              .filter(Boolean)
              .join(' · '),
          }))}
        />
        {sources.error && <Failure error={sources.error} retry={sources.refetch} />}
        {order && (
          <Descriptions style={{ marginTop: 16 }} column={{ xs: 1, sm: 2, lg: 3 }}>
            <Descriptions.Item label="Order">
              <Link to={'/order/' + order.id}>{order.orderNo}</Link>
            </Descriptions.Item>
            <Descriptions.Item label="Customer">
              {order.customer || order.company || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Phone">{order.phone || '—'}</Descriptions.Item>
            <Descriptions.Item label="Order invoices" span={3}>
              <Invoices rows={source.currentData.invoices} />
            </Descriptions.Item>
          </Descriptions>
        )}
      </Card>
      {orderId &&
        (source.error ? (
          <Failure error={source.error} retry={source.refetch} />
        ) : source.isFetching ? (
          <Spin />
        ) : (
          order && (
            <Editor
              key={orderId}
              source={source.currentData}
              initial={params.get('mode') === 'upload' ? 'upload' : 'generate'}
            />
          )
        ))}
    </>
  );
}
function Editor({ source, initial }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState(initial);
  const [file, setFile] = useState(null);
  const [qty, setQty] = useState({});
  const [create, { isLoading }] = orderApi.useCreateCreditNoteMutation();
  const items = source.items.map((item) => {
    const quantity = qty[item.productId] || 0;
    const unit =
      item.discountType === 'fixed'
        ? item.price - item.discount
        : item.price * (1 - item.discount / 100);
    return {
      ...item,
      quantity,
      credit: Math.round((Math.max(0, unit) * quantity + Number.EPSILON) * 100) / 100,
    };
  });
  const selected = items.filter((i) => i.quantity > 0);
  const amount = selected.reduce((sum, i) => sum + i.credit, 0);
  const count = selected.reduce((sum, i) => sum + i.quantity, 0);
  async function submit(values) {
    if (mode === 'upload' && !file) return toast.error('Choose the existing credit note file');
    if (
      !amount ||
      selected.some((i) => i.quantity > i.remainingQuantity || !Number.isInteger(i.quantity))
    )
      return toast.error('Check return quantities');
    const formData = new FormData();
    formData.append(
      'items',
      JSON.stringify(selected.map(({ productId, quantity }) => ({ productId, quantity }))),
    );
    formData.append('documentMode', mode);
    formData.append('creditNoteDate', values.creditNoteDate.format('YYYY-MM-DD'));
    for (const key of ['creditNoteNumber', 'reason', 'remarks'])
      if (values[key]?.trim()) formData.append(key, values[key].trim());
    if (mode === 'upload') formData.append('file', file);
    try {
      const result = await create({ orderId: source.order.id, formData }).unwrap();
      toast.success('Credit note issued');
      navigate(root + '/' + result.creditNote.id, { replace: true });
    } catch (err) {
      toast.error(err.data?.message || 'Could not issue credit note');
    }
  }
  if (!source.canReturn)
    return (
      <Alert
        type="info"
        showIcon
        message="No dispatched quantities remain to credit on this order."
      />
    );
  return (
    <Form
      className="cn-stack"
      layout="vertical"
      disabled={isLoading}
      onFinish={submit}
      initialValues={{ creditNoteDate: dayjs() }}
    >
      <Card title="Credit note details">
        <Radio.Group
          value={mode}
          onChange={(e) => setMode(e.target.value)}
          optionType="button"
          buttonStyle="solid"
          options={[
            { label: 'Generate PDF', value: 'generate' },
            { label: 'Upload existing', value: 'upload' },
          ]}
        />
        <div className="cn-fields">
          <Form.Item
            name="creditNoteNumber"
            label="Credit note number"
            rules={[
              {
                required: mode === 'upload',
                whitespace: true,
                message: 'Enter the number on the uploaded note',
              },
            ]}
          >
            <Input
              maxLength={100}
              placeholder={mode === 'upload' ? 'Number on original' : 'Assigned automatically'}
            />
          </Form.Item>
          <Form.Item label="Credit note date" name="creditNoteDate" rules={[{ required: true }]}>
            <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="Reason" name="reason">
            <Input maxLength={250} placeholder="Reason for return" />
          </Form.Item>
        </div>
        <Form.Item label="Remarks" name="remarks">
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
        {mode === 'upload' && (
          <Space direction="vertical">
            <Attach file={file} setFile={setFile} />
            <Typography.Text type="secondary">
              PDF, PNG or JPEG up to 5 MB. Enter the quantities shown on the original.
            </Typography.Text>
          </Space>
        )}
      </Card>
      <Card title="Return quantities">
        <Table
          rowKey="productId"
          pagination={false}
          dataSource={items}
          scroll={{ x: 870 }}
          columns={[
            {
              title: 'Product',
              render: (_, r) => (
                <>
                  {r.name}
                  <br />
                  <Typography.Text type="secondary">{r.productCode}</Typography.Text>
                </>
              ),
            },
            { title: 'Dispatched', dataIndex: 'dispatchedQuantity', align: 'right' },
            { title: 'Credited', dataIndex: 'returnedQuantity', align: 'right' },
            { title: 'Available', dataIndex: 'remainingQuantity', align: 'right' },
            { title: 'Rate', dataIndex: 'price', render: money, align: 'right' },
            {
              title: 'Discount',
              render: (_, r) => (r.discountType === 'fixed' ? money(r.discount) : r.discount + '%'),
              align: 'right',
            },
            {
              title: 'Return',
              render: (_, r) => (
                <InputNumber
                  aria-label={'Return ' + r.name}
                  precision={0}
                  disabled={!r.returnable || isLoading}
                  min={0}
                  max={r.remainingQuantity}
                  value={r.quantity}
                  onChange={(v) => setQty((prev) => ({ ...prev, [r.productId]: v }))}
                />
              ),
            },
            { title: 'Credit', dataIndex: 'credit', render: money, align: 'right' },
          ]}
        />
      </Card>
      <Card>
        <div className="cn-bar">
          <div>
            <Typography.Title level={4}>
              {count} units · {money(amount)}
            </Typography.Title>
            <Typography.Text type="secondary">
              Issuing this note returns the selected units to stock. To replace a file, open the
              existing note instead.
            </Typography.Text>
          </div>
          <Button
            type="primary"
            htmlType="submit"
            loading={isLoading}
            disabled={!amount || (mode === 'upload' && !file)}
          >
            Issue credit note
          </Button>
        </div>
      </Card>
    </Form>
  );
}
export default function CreditNotes({ create }) {
  const { id } = useParams();
  const can = useCan();
  if (!can('orders', create ? 'write' : 'view'))
    return <Result status="403" title="Order access required" />;
  return (
    <div className="page-wrapper">
      <div className="content cn-stack">
        {(create || id) && <Link to={root}>← All credit notes</Link>}
        {create ? <NewNote /> : id ? <Details key={id} id={id} /> : <Register />}
      </div>
    </div>
  );
}

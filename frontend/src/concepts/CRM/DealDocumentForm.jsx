import { Button, Card, Form, Select, Result, Skeleton, Space } from 'antd';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { crmApi, useGetCrmDealQuery } from '../../api/crmApi';
import useCan from '../../utils/useCan';

export default function DealDocumentForm({ mode }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const can = useCan();
  const { currentData, error } = useGetCrmDealQuery(id);
  const [save, { isLoading }] = crmApi.useSaveDealFileMutation();
  const [file, setFile] = useState(null);
  const { data: types, error: typesError } = crmApi.useGetDocumentTypesQuery();
  const [form] = Form.useForm();
  const code = Form.useWatch('typeCode', form);
  const back = '/crm/deals/' + encodeURIComponent(id) + '?tab=documents';
  const upload = mode === 'upload';
  const action = upload ? 'Upload document' : 'Generate PDF';
  if (!can('crm', 'edit')) return <Result status="403" title="CRM edit access required" />;
  if (error || typesError)
    return <Result status="error" title="Could not load deal or document types" />;
  if (!currentData || !types) return <Skeleton active />;
  const docs = currentData.documents || {};
  const sources = docs[types.find((t) => t.code === code)?.sourceGroup] || [];
  const existing = docs.files?.find((f) => f.typeCode === code);
  const options = types
    .filter((t) => upload || docs[t.sourceGroup]?.length)
    .map((t) => ({ value: t.code, label: t.name }));
  async function submit(values) {
    let body = values;
    if (upload) {
      if (!file || !file.size || file.size > 5 * 1024 * 1024)
        return toast.error('Choose a non-empty file up to 5 MB');
      body = new FormData();
      body.append('typeCode', values.typeCode);
      body.append('file', file);
    }
    try {
      await save({ id, mode, body }).unwrap();
      toast.success('Document saved');
      navigate(back);
    } catch (err) {
      toast.error(err.data?.message || 'Could not save document');
    }
  }
  return (
    <Card title={action} style={{ maxWidth: 720, margin: '24px auto' }}>
      <Link to={back}>{currentData.deal.title}</Link>
      <Form
        initialValues={{ typeCode: options.find((o) => o.value === params.get('type'))?.value }}
        form={form}
        key={id + mode}
        layout="vertical"
        onFinish={submit}
      >
        <Form.Item name="typeCode" label="Document type" rules={[{ required: true }]}>
          <Select
            showSearch
            optionFilterProp="label"
            options={options}
            onChange={() => form.resetFields(['sourceId'])}
            placeholder="Choose a type"
          />
        </Form.Item>
        {!upload && !options.length && (
          <p>Link a supported document to this deal before generating a PDF.</p>
        )}
        {existing && (
          <p>
            Saving will replace the current {existing.typeName} file, {existing.filename}.
          </p>
        )}
        {upload ? (
          <Form.Item label="File" extra="PDF, PNG, JPEG or UTF-8 text up to 5 MB">
            <input
              aria-label="File"
              required
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.txt"
              onChange={(e) => setFile(e.target.files[0])}
            />
          </Form.Item>
        ) : (
          <Form.Item name="sourceId" label="Linked document" rules={[{ required: true }]}>
            <Select
              disabled={!sources.length}
              options={sources.map((doc) => ({
                value: doc.id,
                label: [doc.reference || doc.id, doc.dispatchNumber].filter(Boolean).join(' / '),
              }))}
            />
          </Form.Item>
        )}
        <Space>
          <Button htmlType="submit" type="primary" loading={isLoading}>
            {action}
          </Button>
          <Link to={back}>Cancel</Link>
        </Space>
      </Form>
    </Card>
  );
}

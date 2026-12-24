import { useState } from 'react';
import { Alert, Button, Card, Form, Input, Space, Table, Tag, Typography } from 'antd';
import { toast } from 'sonner';
import { PlusOutlined } from '../../components/Common/AppIcons.js';
import ModalShell from '../../components/Common/ModalShell';
import { settingsApi } from '../../api/settingsApi';
import { ADMIN_ROLES } from '../../apps/registry';
import { useRoles } from '../../utils/useCan';

const sources = {
  quotations: 'Quotation',
  orders: 'Order',
  dispatches: 'Dispatch',
  invoices: 'Invoice',
  challans: 'Delivery challan',
};

export default function DocumentTypes() {
  const admin = useRoles().some((role) => ADMIN_ROLES.includes(role));
  const {
    data = [],
    isFetching,
    error,
    refetch,
  } = settingsApi.useListAdminDocumentTypesQuery(undefined, {
    skip: !admin,
    refetchOnMountOrArgChange: true,
  });
  const [save, { isLoading }] = settingsApi.useSaveDocumentTypeMutation();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [form] = Form.useForm();
  if (!admin) return <Alert type="error" message="Administrators only" />;
  const term = search.trim().toLowerCase();
  const rows = data.filter((row) =>
    [row.name, row.code].some((value) => value.toLowerCase().includes(term)),
  );
  function open(row = {}) {
    setEditing(row);
  }
  async function submit({ name, code }) {
    try {
      await save(editing.code ? { existingCode: editing.code, name } : { name, code }).unwrap();
      toast.success(editing.code ? 'Document type renamed' : 'Document type added');
      setEditing(null);
      setSearch('');
    } catch (err) {
      toast.error(err.data?.message || 'Could not save the document type.');
    }
  }
  return (
    <div className="page-wrapper">
      <div className="content">
        <Typography.Title level={3}>Document types</Typography.Title>
        <Typography.Paragraph>
          Each deal keeps one current file per type. New types are available for uploads. Types with
          a PDF source also support generation from a linked record.
        </Typography.Paragraph>
        <Card
          title="Deal document types"
          extra={
            <Button type="primary" icon={<PlusOutlined />} onClick={() => open()}>
              Add type
            </Button>
          }
        >
          {error ? (
            <Alert
              showIcon
              type="error"
              message="Could not load document types"
              action={<Button onClick={() => refetch()}>Retry</Button>}
            />
          ) : (
            <>
              <Space wrap style={{ marginBottom: 16 }}>
                <Input
                  allowClear
                  aria-label="Search document types"
                  placeholder="Search by name or code"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Typography.Text type="secondary">
                  {rows.length} of {data.length} types
                </Typography.Text>
              </Space>
              <Table
                className="erp-list-table"
                rowKey="code"
                loading={isFetching}
                scroll={{ x: 720 }}
                dataSource={rows}
                pagination={{ pageSize: 20, hideOnSinglePage: true }}
                columns={[
                  {
                    title: 'Name',
                    dataIndex: 'name',
                    sorter: (a, b) => a.name.localeCompare(b.name),
                  },
                  {
                    title: 'Code',
                    dataIndex: 'code',
                    render: (code) => <Typography.Text code>{code}</Typography.Text>,
                  },
                  {
                    title: 'PDF source',
                    dataIndex: 'sourceGroup',
                    render: (group) =>
                      group ? (
                        <Tag color="blue">{sources[group] || group}</Tag>
                      ) : (
                        <Tag>Upload only</Tag>
                      ),
                  },
                  {
                    title: 'Current files',
                    dataIndex: 'fileCount',
                    align: 'right',
                    sorter: (a, b) => a.fileCount - b.fileCount,
                  },
                  {
                    title: 'Actions',
                    align: 'right',
                    render: (_, row) => (
                      <Button
                        type="link"
                        aria-label={'Rename ' + row.name}
                        onClick={() => open(row)}
                      >
                        Rename
                      </Button>
                    ),
                  },
                ]}
              />
            </>
          )}
        </Card>
        <ModalShell
          open={!!editing}
          destroyOnHidden
          title={editing?.code ? 'Rename document type' : 'Add document type'}
          okText={editing?.code ? 'Save name' : 'Add type'}
          confirmLoading={isLoading}
          onOk={() => form.submit()}
          onCancel={() => setEditing(null)}
        >
          <Form
            layout="vertical"
            form={form}
            preserve={false}
            initialValues={editing || {}}
            onFinish={submit}
          >
            <Form.Item
              name="name"
              label="Name"
              rules={[{ required: true, whitespace: true, message: 'Enter a document type name.' }]}
            >
              <Input maxLength={100} placeholder="Example — Site survey" />
            </Form.Item>
            <Form.Item
              name="code"
              label="Code"
              extra={
                editing?.code
                  ? 'The code stays the same for all linked files.'
                  : 'Use lowercase letters, numbers and underscores. The code cannot be changed later.'
              }
              rules={[
                {
                  required: true,
                  pattern: /^[a-z][a-z0-9_]{0,39}$/,
                  message:
                    'Start with a lowercase letter and use only lowercase letters, digits and underscores.',
                },
              ]}
            >
              <Input disabled={!!editing?.code} maxLength={40} placeholder="site_survey" />
            </Form.Item>
          </Form>
        </ModalShell>
      </div>
    </div>
  );
}

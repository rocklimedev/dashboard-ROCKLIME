import { useState } from 'react';
import { Alert, Button, Input, Select, Space, Table, Tag, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { crmApi } from '../../api/crmApi';
import {
  SearchOutlined,
  UploadOutlined,
  FileTextOutlined,
} from '../../components/Common/AppIcons.js';
import { documentChecklist } from './documentFolders.mjs';
import Download from './DocumentDownload';

export default function DealDocuments({ id, documents, canEdit, children }) {
  const { data: types = [], isLoading, isError, refetch } = crmApi.useGetDocumentTypesQuery();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('All types');
  const rows = documentChecklist(types, documents);
  const visible = rows.filter(
    (row) =>
      (scope === 'All types' || scope === row.state) &&
      [
        row.name,
        ...row.items.map((i) => i.file.filename),
        ...row.records.map((r) => r.reference),
      ].some((value) => value?.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const base = '/crm/deals/' + encodeURIComponent(id) + '/documents/';
  function expanded(row) {
    const suffix = '?type=' + encodeURIComponent(row.code);
    return (
      <div className="deal-doc-expanded">
        {row.records.map((record) => (
          <Link key={record.id} to={'/orders/credit-notes/' + encodeURIComponent(record.id)}>
            Credit note {record.reference || record.id}
          </Link>
        ))}
        {row.items.map((item) => (
          <div className="deal-doc-line" key={item.key}>
            <Space wrap>
              <Tag>{item.kind}</Tag>
              {item.source ? (
                <Link to={item.source}>{item.file.filename}</Link>
              ) : (
                item.file.filename
              )}
              {item.status && <Tag>{item.status}</Tag>}
              {item.date && (
                <Typography.Text type="secondary">
                  {new Date(item.date).toLocaleDateString('en-IN')}
                </Typography.Text>
              )}
            </Space>
            <Download deal={id} item={item} />
          </div>
        ))}
        {!row.saved && (
          <Typography.Text type="secondary">
            {row.available
              ? 'A current PDF is available. No copy has been saved to this deal.'
              : 'No file is linked to this deal for this type.'}
          </Typography.Text>
        )}
        {canEdit && (
          <Space wrap>
            {row.canGenerate && <Link to={base + 'create' + suffix}>Generate PDF</Link>}
            <Link to={base + 'upload' + suffix}>Upload {row.name}</Link>
          </Space>
        )}
      </div>
    );
  }
  return (
    <section className="crm-section deal-documents" aria-labelledby="deal-documents">
      <div className="deal-doc-tools">
        <h3 id="deal-documents" className="crm-section__title">
          Documents
        </h3>
        <Input
          allowClear
          aria-label="Search documents"
          placeholder="Search types or files"
          prefix={<SearchOutlined />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Select
          aria-label="Document status"
          value={scope}
          onChange={setScope}
          options={['All types', 'Saved', 'PDF available', 'Record only', 'No file'].map(
            (value) => ({ value, label: value }),
          )}
        />
        {canEdit && (
          <Button type="primary" icon={<UploadOutlined />} href={base + 'upload'}>
            Upload
          </Button>
        )}
      </div>
      <div className="deal-doc-links">
        <Link to={'/crm/files?deal=' + encodeURIComponent(id)}>Open in File Manager</Link>
        {canEdit && <Link to={base + 'create'}>Create document</Link>}
        {children}
      </div>
      {isError && (
        <Alert
          type="warning"
          message="Could not load all document types"
          action={<Button onClick={refetch}>Retry</Button>}
        />
      )}
      <Table
        className="erp-list-table"
        rowKey="code"
        loading={isLoading}
        pagination={false}
        dataSource={visible}
        scroll={{ x: 550 }}
        expandable={{ expandedRowRender: expanded, expandRowByClick: true }}
        columns={[
          {
            title: 'Document type',
            render: (_, row) => (
              <Space>
                <FileTextOutlined />
                {row.name}
              </Space>
            ),
          },
          {
            title: 'Status',
            render: (_, row) => (
              <Tag color={row.saved ? 'green' : row.available ? 'blue' : undefined}>
                {row.state}
              </Tag>
            ),
          },
          { title: 'Saved or linked', dataIndex: 'saved', align: 'right' },
          { title: 'Current PDFs', dataIndex: 'available', align: 'right' },
        ]}
      />
    </section>
  );
}

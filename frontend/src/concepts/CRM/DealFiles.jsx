import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Breadcrumb,
  Button,
  Typography,
  Empty,
  Input,
  Pagination,
  Result,
  Spin,
  Table,
  Tag,
} from 'antd';
import { FolderOpenOutlined } from '../../components/Common/AppIcons.js';
import Download from './DocumentDownload';
import './crm.css';
import './CrmBoard.styles.css';
import './DealFiles.styles.css';
import { crmApi } from '../../api/crmApi';
import { documentFolders } from './documentFolders.mjs';

function FolderGrid({ entries }) {
  if (!entries.length) return <Empty description="No matching folders" />;
  return (
    <div className="deal-folders">
      {entries.map(({ to, title, subtitle, key }) => (
        <Link key={key} to={to} className="crm-card deal-folder">
          <span className="deal-folder__icon">
            <FolderOpenOutlined />
          </span>
          <span className="deal-folder__details">
            <span className="crm-card__title">{title}</span>
            {subtitle && (
              <span className="crm-card__who" title={subtitle}>
                {subtitle}
              </span>
            )}
          </span>
        </Link>
      ))}
    </div>
  );
}

export default function DealFiles() {
  const [params, setParams] = useSearchParams();
  return <FileBrowser key={params.toString()} params={params} setParams={setParams} />;
}

function FileBrowser({ params, setParams }) {
  const navigate = useNavigate();
  const deal = params.get('deal');
  const type = deal && params.get('type');
  const q = params.get('q') || '';
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  const limit = 24;
  const list = crmApi.useGetCrmDealsQuery({ q, page, limit }, { skip: !!deal });
  const details = crmApi.useGetCrmDealQuery(deal, { skip: !deal, refetchOnMountOrArgChange: true });
  const active = deal ? details : list;
  const data = active.currentData;
  const folders = documentFolders(details.currentData?.documents);
  const folder = folders.find((f) => f.code === type);
  const [filter, setFilter] = useState('');
  function url(id, code) {
    const next = new URLSearchParams(params);
    next.delete('deal');
    next.delete('type');
    if (id) next.set('deal', id);
    if (code) next.set('type', code);
    return '/crm/files?' + next;
  }
  const title = data?.deal?.title || deal;
  const matches = (value) => value.toLowerCase().includes(filter.trim().toLowerCase());
  return (
    <div className="page-wrapper crm-page">
      <div className="content crm-pipeline deal-files">
        <div className="crm-head">
          <div>
            <Typography.Title level={3} className="mb-0">
              File Manager
            </Typography.Title>
            <Typography.Text type="secondary">Browse deal documents by type</Typography.Text>
          </div>
          {deal && (
            <Button
              type="primary"
              onClick={() => navigate('/crm/deals/' + encodeURIComponent(deal))}
            >
              View deal
            </Button>
          )}
        </div>
        <div className="crm-filters justify-content-between">
          <Breadcrumb
            items={[
              { title: <Link to={url()}>Deals</Link> },
              ...(deal ? [{ title: <Link to={url(deal)}>{title}</Link> }] : []),
              ...(type ? [{ title: folder?.name || type }] : []),
            ]}
          />
          {deal ? (
            <Input
              allowClear
              className="deal-files__search"
              placeholder={type ? 'Filter files' : 'Filter document types'}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          ) : (
            <Input.Search
              key={q}
              allowClear
              defaultValue={q}
              className="deal-files__search"
              placeholder="Search deals, contacts or companies"
              onSearch={(value) => setParams(value.trim() ? { q: value.trim() } : {})}
            />
          )}
        </div>
        {active.isError ? (
          <Result
            status="warning"
            title="Unable to load this folder"
            extra={<Button onClick={() => active.refetch()}>Retry</Button>}
          />
        ) : !data ? (
          <Spin />
        ) : !deal ? (
          <>
            <FolderGrid
              entries={(data.data || []).map((d) => ({
                key: d.id,
                to: url(d.id),
                title: d.title || d.id,
                subtitle: [d.customerName || d.contactName || d.company, d.city, d.stage]
                  .filter(Boolean)
                  .join(' · '),
              }))}
            />
            <Pagination
              className="mt-3 justify-content-end"
              hideOnSinglePage
              showSizeChanger={false}
              current={page}
              pageSize={limit}
              total={data.total}
              onChange={(p) => setParams({ q, page: String(p) })}
            />
          </>
        ) : !type ? (
          <FolderGrid
            entries={folders
              .filter((f) => matches(f.name))
              .map((f) => ({
                key: f.code,
                title: f.name,
                to: url(deal, f.code),
                subtitle: f.items.length + (f.items.length === 1 ? ' file' : ' files'),
              }))}
          />
        ) : !folder ? (
          <Empty description="No files available in this folder" />
        ) : (
          <Table
            className="erp-list-table"
            rowKey="key"
            scroll={{ x: 650 }}
            pagination={{ hideOnSinglePage: true }}
            dataSource={folder.items.filter((i) => matches(i.file.filename))}
            columns={[
              { title: 'File name', render: (_, i) => i.file.filename },
              { title: 'Version', render: (_, i) => <Tag>{i.kind}</Tag> },
              {
                title: 'Date or status',
                render: (_, i) =>
                  i.date ? new Date(i.date).toLocaleDateString() : i.status || '—',
              },
              { title: 'Action', render: (_, i) => <Download deal={deal} item={i} /> },
            ]}
          />
        )}
      </div>
    </div>
  );
}

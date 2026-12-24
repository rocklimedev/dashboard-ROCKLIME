import { parse, combine } from './pricingWorkbook.mjs';
import {
  ArrowLeftOutlined,
  FileExcelOutlined,
  InboxOutlined,
  UploadOutlined,
} from '../../components/Common/AppIcons.js';
import PageHeader from '../../components/Common/PageHeader';
import './UpdatePricing.styles.css';
import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Select,
  Space,
  Steps,
  Table,
  Typography,
  Upload,
} from 'antd';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import useCan from '../../utils/useCan';
import { baseApi } from '../../store/baseApi';

const api = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    previewPricing: builder.mutation({
      query: (body) => ({ url: '/products/pricing/preview', method: 'POST', body }),
    }),
    commitPricing: builder.mutation({
      query: (body) => ({ url: '/products/pricing/commit', method: 'POST', body }),
      invalidatesTags: ['Product', 'ProductInventory'],
    }),
  }),
});
function template() {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['Product Code', 'New Selling Price', 'Product Name']]);
  sheet['!cols'] = [{ wch: 28 }, { wch: 24 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(book, sheet, 'Pricing');
  XLSX.writeFile(book, 'Pricing-template.xlsx');
}
export default function UpdatePricing() {
  const can = useCan();
  const [file, setFile] = useState();
  const [sheets, setSheets] = useState([]);
  const total = sheets.reduce((sum, s) => sum + s.rows.length, 0);
  const ready =
    total > 0 &&
    total <= 5000 &&
    sheets.every((s) => s.code != null && s.price != null && s.code !== s.price);
  const [selected, setSelected] = useState(new Set());
  function selectMissing(indices) {
    setSelected(new Set(indices));
    setConfirmed(false);
  }
  const [review, setReview] = useState();
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [done, setDone] = useState(0);
  const [reading, setReading] = useState(false);
  const [preview, p] = api.usePreviewPricingMutation();
  const [commit, c] = api.useCommitPricingMutation();
  const busy = reading || p.isLoading || c.isLoading;
  if (!can('products', 'edit'))
    return (
      <div className="page-wrapper">
        <PageHeader title="Update pricing" />
        <div className="content">
          <Alert type="warning" message="Product edit permission is required to update pricing." />
        </div>
      </div>
    );
  function reset() {
    selectMissing([]);
    setReview(null);
    setConfirmed(false);
    setError('');
    setDone(0);
  }
  function choose(book, names) {
    reset();
    const selected = [],
      warnings = [];
    for (const name of names) {
      try {
        selected.push(
          (book === file?.book && sheets.find((s) => s.name === name)) || parse(book, name),
        );
      } catch (e) {
        warnings.push(name + ' — ' + e.message);
      }
    }
    setSheets(selected);
    setError(warnings.join(' · '));
  }
  async function load(input) {
    reset();
    setFile(null);
    setSheets([]);
    setReading(true);
    try {
      if (input.size > 5 * 1024 * 1024) throw Error('Choose a file under 5 MB.');
      const book = XLSX.read(await input.arrayBuffer(), { type: 'array', raw: true });
      setFile({ book, label: input.name });
      choose(book, book.SheetNames.slice(0, 1));
    } catch (e) {
      setError(e.message);
    } finally {
      setReading(false);
    }
  }
  function field(sheet, key, label, options) {
    return (
      <label>
        {label}
        <br />
        <Select
          aria-label={sheet.name + ' ' + label}
          allowClear={key === 'productName'}
          placeholder={key === 'productName' ? 'Use imported code' : 'Choose column'}
          className="pricing-select"
          disabled={busy}
          value={sheet[key]}
          options={options}
          onChange={(value) => {
            reset();
            setSheets(sheets.map((s) => (s === sheet ? { ...s, [key]: value } : s)));
          }}
        />
      </label>
    );
  }
  async function inspect() {
    reset();
    const { body, locations } = combine(file.book, sheets);
    try {
      setReview({ ...(await preview(body).unwrap()), body, locations });
    } catch (e) {
      setError(e.data?.message || 'Preview failed. Check your file and retry.');
    }
  }
  async function save() {
    try {
      const result = await commit({
        ...review.body,
        createRows: [...selected],
        confirmed,
        token: review.token,
      }).unwrap();
      reset();
      setDone(result);
      setSheets([]);
      setFile(null);
    } catch (e) {
      reset();
      setError(
        e.data?.message || 'Could not confirm the update. Preview again to verify current prices.',
      );
    }
  }
  const options = (sheet) =>
    sheet.headers.map((h, i) => ({
      label: XLSX.utils.encode_col(i + sheet.start) + ' · ' + (h || 'Untitled'),
      value: i,
    }));
  const eligible = review?.review.flatMap((r, i) => (r.canCreate ? [i] : [])) || [];
  const status = (r) =>
    r.canCreate
      ? selected.has(r.index)
        ? 'Add'
        : 'Missing'
      : r.error
        ? 'Skipped'
        : r.changed
          ? 'Change'
          : 'Unchanged';
  const errors = review?.review.filter((r) => r.error).length;
  const uploadProps = {
    accept: '.xlsx,.xls,.csv',
    disabled: busy,
    showUploadList: false,
    multiple: false,
    beforeUpload(input, files) {
      if (input === files[0]) load(input);
      return false;
    },
  };
  return (
    <div className="page-wrapper">
      <PageHeader
        title="Update pricing"
        subtitle="Import selling prices, match products and approve changes before saving"
      />
      <div className="content">
        <div className="pricing-workspace">
          <Space wrap>
            <Link to="/inventory/products">
              <Button icon={<ArrowLeftOutlined />}>Manage products</Button>
            </Link>
            <Button icon={<FileExcelOutlined />} onClick={template}>
              Download template
            </Button>
          </Space>
          <Steps
            current={done ? 3 : review ? 2 : sheets.length ? 1 : 0}
            items={['Import file', 'Map columns', 'Review and update'].map((title) => ({ title }))}
          />
          {error && <Alert type="error" message={error} showIcon />}
          {!!done && (
            <Alert
              type="success"
              showIcon
              message={
                done.count +
                ' prices updated · ' +
                done.created +
                ' products added · ' +
                done.skipped +
                ' rows skipped'
              }
              action={<Button onClick={reset}>Start another import</Button>}
            />
          )}
          {!done && (
            <Card title="Pricing file">
              {!file ? (
                <div className="pricing-import">
                  <Upload.Dragger {...uploadProps}>
                    <p className="ant-upload-drag-icon">
                      <InboxOutlined />
                    </p>
                    <p className="ant-upload-text">
                      {reading ? 'Reading file…' : 'Choose a file or drop it here'}
                    </p>
                    <p className="ant-upload-hint">Excel or CSV · Up to 5 MB</p>
                  </Upload.Dragger>
                  <div>
                    <Typography.Text strong>Prepare your worksheet</Typography.Text>
                    <ul className="pricing-instructions">
                      <li>Use one row per product, up to 5,000 rows across selected worksheets.</li>
                      <li>Format ERP or company codes as text to keep leading zeros.</li>
                      <li>Enter the new selling price in INR, with up to two decimal places.</li>
                      <li>
                        Different column headings are fine. Check the suggested matches in the next
                        step.
                      </li>
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="pricing-file">
                  <div className="pricing-filename">
                    <FileExcelOutlined /> <strong>{file.label}</strong>
                  </div>
                  <div>
                    <Checkbox
                      disabled={busy}
                      checked={sheets.length === file.book.SheetNames.length}
                      indeterminate={!!sheets.length && sheets.length < file.book.SheetNames.length}
                      onChange={(e) =>
                        choose(file.book, e.target.checked ? file.book.SheetNames : [])
                      }
                    >
                      Select all worksheets
                    </Checkbox>
                    <Select
                      mode="multiple"
                      allowClear
                      maxTagCount="responsive"
                      className="pricing-select"
                      aria-label="Worksheets"
                      disabled={busy}
                      value={sheets.map((s) => s.name)}
                      placeholder="Choose worksheets"
                      options={file.book.SheetNames.map((value) => ({ value, label: value }))}
                      onChange={(names) => choose(file.book, names)}
                    />
                  </div>
                  <Upload {...uploadProps}>
                    <Button icon={<UploadOutlined />} disabled={busy}>
                      Replace file
                    </Button>
                  </Upload>
                </div>
              )}
            </Card>
          )}

          {sheets.length > 0 && (
            <Card title="Column mapping" extra={sheets.length + ' selected · ' + total + ' rows'}>
              <div className="pricing-review">
                {sheets.map((sheet) => (
                  <div key={sheet.name}>
                    <Typography.Text strong>
                      {sheet.name} · {sheet.rows.length} rows
                    </Typography.Text>
                    <div className="pricing-fields">
                      {field(sheet, 'by', 'Match products by', [
                        { label: 'ERP product code', value: 'product' },
                        { label: 'Company code', value: 'company' },
                      ])}
                      {field(sheet, 'code', 'Code column', options(sheet))}
                      {field(sheet, 'price', 'New selling price (₹)', options(sheet))}
                      {field(sheet, 'productName', 'Product name (optional)', options(sheet))}
                      <Button
                        disabled={busy}
                        onClick={() =>
                          choose(
                            file.book,
                            sheets.filter((s) => s !== sheet).map((s) => s.name),
                          )
                        }
                      >
                        Remove
                      </Button>
                    </div>
                    {sheet.code != null && sheet.code === sheet.price && (
                      <Typography.Text type="danger">
                        Choose separate code and price columns.
                      </Typography.Text>
                    )}
                  </div>
                ))}
                {total > 5000 && (
                  <Alert
                    type="warning"
                    message="Select up to 5,000 rows at a time. Import the remaining worksheets separately."
                  />
                )}
                <div>
                  <Button
                    type="primary"
                    disabled={busy || !ready}
                    loading={p.isLoading}
                    onClick={inspect}
                  >
                    Preview {total} rows
                  </Button>
                </div>
              </div>
            </Card>
          )}
          {review && (
            <Card title="Review price changes">
              <div className="pricing-review">
                <Alert
                  type={errors > selected.size ? 'warning' : 'info'}
                  message={
                    review.count +
                    ' prices to update · ' +
                    selected.size +
                    ' products to add · ' +
                    (total - errors - review.count) +
                    ' unchanged · ' +
                    (errors - selected.size) +
                    ' skipped'
                  }
                  description={
                    eligible.length
                      ? 'New products start with zero stock. The imported code becomes the ERP code and serves as the name when no name is provided. Unselected missing products will be skipped.'
                      : 'Review matched prices before saving. Rows marked Skipped will be excluded.'
                  }
                />
                {eligible.length > 0 && (
                  <Checkbox
                    disabled={busy}
                    checked={selected.size === eligible.length}
                    indeterminate={selected.size > 0 && selected.size < eligible.length}
                    onChange={(e) => selectMissing(e.target.checked ? eligible : [])}
                  >
                    Add all {eligible.length} missing products across all worksheets and pages
                  </Checkbox>
                )}
                <Table
                  className="erp-list-table"
                  size="small"
                  scroll={{ x: 1050 }}
                  rowKey="index"
                  pagination={{ pageSize: 25, showSizeChanger: false }}
                  dataSource={review.review.map((r, i) => ({
                    ...r,
                    index: i,
                    ...review.locations[i],
                    input: review.body.rows[i].price,
                  }))}
                  columns={[
                    ...(eligible.length
                      ? [
                          {
                            title: 'Add',
                            width: 58,
                            render: (_, r) =>
                              r.canCreate ? (
                                <Checkbox
                                  aria-label={
                                    'Add ' + r.code + ' from ' + r.sheet + ' row ' + r.line
                                  }
                                  disabled={busy}
                                  checked={selected.has(r.index)}
                                  onChange={(e) => {
                                    const next = new Set(selected);
                                    if (e.target.checked) next.add(r.index);
                                    else next.delete(r.index);
                                    selectMissing(next);
                                  }}
                                />
                              ) : null,
                          },
                        ]
                      : []),
                    {
                      title: 'Worksheet',
                      dataIndex: 'sheet',
                      filters: sheets.map((s) => ({ text: s.name, value: s.name })),
                      onFilter: (value, r) => r.sheet === value,
                    },
                    { title: 'Row', dataIndex: 'line' },
                    { title: 'Imported code', dataIndex: 'code' },
                    { title: 'ERP code', dataIndex: 'productCode' },
                    { title: 'Product', dataIndex: 'name' },
                    { title: 'Current ₹', dataIndex: 'old', render: (v) => v || '—' },
                    { title: 'Proposed ₹', render: (_, r) => r.next ?? r.input },
                    {
                      title: 'Status',
                      filters: ['Missing', 'Add', 'Skipped', 'Change', 'Unchanged'].map(
                        (value) => ({
                          text: value,
                          value,
                        }),
                      ),
                      onFilter: (v, r) => (v === 'Missing' ? r.canCreate : status(r) === v),
                      render: (_, r) =>
                        r.canCreate ? (
                          <Typography.Text type={selected.has(r.index) ? 'success' : 'warning'}>
                            {selected.has(r.index) ? 'Add product' : 'Product not found'}
                          </Typography.Text>
                        ) : r.error ? (
                          <Typography.Text type="warning">Skipped · {r.error}</Typography.Text>
                        ) : (
                          status(r)
                        ),
                    },
                  ]}
                />
                {review.token && (review.count > 0 || selected.size > 0) && (
                  <div className="pricing-approval">
                    <Checkbox
                      disabled={busy}
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    >
                      I approve {review.count} price updates and {selected.size} new products across
                      all pages.
                    </Checkbox>
                    <Button
                      type="primary"
                      loading={c.isLoading}
                      disabled={!confirmed || busy}
                      onClick={save}
                    >
                      Save {review.count + selected.size} changes
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

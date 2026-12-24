import {
  ArrowLeftOutlined,
  FileExcelOutlined,
  InboxOutlined,
  UploadOutlined,
} from '@ant-design/icons';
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
  const sheet = XLSX.utils.aoa_to_sheet([['Product Code', 'New Selling Price']]);
  sheet['!cols'] = [{ wch: 28 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(book, sheet, 'Pricing');
  XLSX.writeFile(book, 'Pricing-template.xlsx');
}
function suggest(headers, aliases) {
  const hits = headers.flatMap((h, i) =>
    aliases.includes(
      String(h)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ''),
    )
      ? [i]
      : [],
  );
  return hits.length === 1 ? hits[0] : undefined;
}
function parse(book, name) {
  const sheet = book.Sheets[name];
  const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
  if (range.e.r - range.s.r > 5000 || range.e.c - range.s.c > 199)
    throw Error('Use up to 5,000 data rows and 200 columns per sheet.');
  const [headers, ...data] = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    blankrows: true,
    raw: true,
  });
  const rows = data
    .map((cells, i) => ({ cells, line: range.s.r + i + 2 }))
    .filter((r) => r.cells.some((c) => String(c).trim()));
  if (!headers || !rows.length) throw Error('Include column headings and at least one data row.');
  const product = suggest(headers, [
    'productcode',
    'erpproductcode',
    'erpcode',
    'sku',
    'itemcode',
    'stockcode',
    'code',
  ]);
  const company = suggest(headers, [
    'companycode',
    'manufacturercode',
    'vendorcode',
    'suppliercode',
    'articlecode',
  ]);
  const price = suggest(headers, [
    'newsellingprice',
    'sellingprice',
    'newprice',
    'mrp',
    'price',
    'rate',
    'listprice',
    'revisedmrp',
    'newmrp',
    'retailprice',
    'mrpinr',
    'sellingpriceinr',
  ]);
  return {
    name,
    headers,
    rows,
    start: range.s.c,
    by: product === undefined && company !== undefined ? 'company' : 'product',
    code: product ?? company,
    price,
  };
}
export default function UpdatePricing() {
  const can = useCan();
  const [file, setFile] = useState();
  const [sheet, setSheet] = useState();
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
    setReview(null);
    setConfirmed(false);
    setError('');
    setDone(0);
  }
  function choose(book, name) {
    reset();
    setSheet(null);
    try {
      setSheet(parse(book, name));
    } catch (e) {
      setError(e.message);
    }
  }
  async function load(input) {
    reset();
    setFile(null);
    setSheet(null);
    setReading(true);
    try {
      if (input.size > 5 * 1024 * 1024) throw Error('Choose a file under 5 MB.');
      const book = XLSX.read(await input.arrayBuffer(), { type: 'array', raw: true });
      setFile({ book, label: input.name });
      choose(book, book.SheetNames[0]);
    } catch (e) {
      setError(e.message);
    } finally {
      setReading(false);
    }
  }
  function field(key, label, options) {
    return (
      <label>
        {label}
        <br />
        <Select
          aria-label={label}
          placeholder="Choose column"
          className="pricing-select"
          disabled={busy}
          value={sheet[key]}
          options={options}
          onChange={(value) => {
            reset();
            setSheet({ ...sheet, [key]: value });
          }}
        />
      </label>
    );
  }
  async function inspect() {
    reset();
    const { by, rows, code, price, start, name } = sheet;
    const ws = file.book.Sheets[name];
    const body = {
      by,
      rows: rows.map(({ cells, line }) => {
        const cell = ws[XLSX.utils.encode_cell({ r: line - 1, c: start + code })];
        return {
          code: String(
            cell?.t === 'n' && cell.w && /^0\d+$/.test(cell.w) ? cell.w : cells[code],
          ).trim(),
          price: String(cells[price]).trim(),
        };
      }),
    };
    try {
      setReview({ ...(await preview(body).unwrap()), body });
    } catch (e) {
      setError(e.data?.message || 'Preview failed. Check your file and retry.');
    }
  }
  async function save() {
    try {
      const result = await commit({ ...review.body, confirmed, token: review.token }).unwrap();
      reset();
      setDone(result.count);
      setSheet(null);
      setFile(null);
    } catch (e) {
      reset();
      setError(
        e.data?.message || 'Could not confirm the update. Preview again to verify current prices.',
      );
    }
  }
  const options = sheet?.headers.map((h, i) => ({
    label: XLSX.utils.encode_col(i + sheet.start) + ' · ' + (h || 'Untitled'),
    value: i,
  }));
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
              <Button icon={<ArrowLeftOutlined />}>Inventory</Button>
            </Link>
            <Link to="/settings/maintenance">
              <Button>Maintenance tools</Button>
            </Link>
            <Button icon={<FileExcelOutlined />} onClick={template}>
              Download template
            </Button>
          </Space>
          <Steps
            current={done ? 3 : review ? 2 : sheet ? 1 : 0}
            items={['Import file', 'Map columns', 'Review and update'].map((title) => ({ title }))}
          />
          {error && <Alert type="error" message={error} showIcon />}
          {!!done && (
            <Alert
              type="success"
              showIcon
              message={done + ' product prices updated.'}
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
                      <li>Use one row per product, up to 5,000 rows per worksheet.</li>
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
                  <label>
                    Worksheet
                    <br />
                    <Select
                      className="pricing-select"
                      aria-label="Worksheet"
                      disabled={busy}
                      value={sheet?.name}
                      placeholder="Select worksheet"
                      options={file.book.SheetNames.map((value) => ({ value, label: value }))}
                      onChange={(name) => choose(file.book, name)}
                    />
                  </label>
                  <Upload {...uploadProps}>
                    <Button icon={<UploadOutlined />} disabled={busy}>
                      Replace file
                    </Button>
                  </Upload>
                </div>
              )}
            </Card>
          )}
          {sheet && (
            <Card
              title="Column mapping"
              extra={<Typography.Text type="secondary">{sheet.rows.length} rows</Typography.Text>}
            >
              <div className="pricing-fields">
                {field('by', 'Match products by', [
                  { label: 'ERP product code', value: 'product' },
                  { label: 'Company code', value: 'company' },
                ])}
                {field('code', 'Code column', options)}
                {field('price', 'New selling price (₹)', options)}
                <Button
                  type="primary"
                  disabled={
                    busy || sheet.code == null || sheet.price == null || sheet.code === sheet.price
                  }
                  loading={p.isLoading}
                  onClick={inspect}
                >
                  Preview {sheet.rows.length} rows
                </Button>
              </div>
              {sheet.code != null && sheet.code === sheet.price && (
                <Typography.Text type="danger">
                  Choose separate columns for the product code and price.
                </Typography.Text>
              )}
            </Card>
          )}
          {review && (
            <Card title="Review price changes">
              <div className="pricing-review">
                <Alert
                  type={errors ? 'error' : 'info'}
                  message={
                    review.count +
                    ' changes · ' +
                    (sheet.rows.length - errors - review.count) +
                    ' unchanged · ' +
                    errors +
                    ' errors'
                  }
                  description={
                    errors
                      ? 'Correct the source file or mapping and preview again. No updates can be applied yet.'
                      : 'Check the matched products and prices below. Nothing has been saved.'
                  }
                />
                <Table
                  size="small"
                  scroll={{ x: 850 }}
                  rowKey="line"
                  pagination={{ pageSize: 25, showSizeChanger: false }}
                  dataSource={review.review.map((r, i) => ({
                    ...r,
                    line: sheet.rows[i].line,
                    input: review.body.rows[i].price,
                  }))}
                  columns={[
                    { title: 'Row', dataIndex: 'line' },
                    { title: 'Imported code', dataIndex: 'code' },
                    { title: 'ERP code', dataIndex: 'productCode' },
                    { title: 'Product', dataIndex: 'name' },
                    { title: 'Current ₹', dataIndex: 'old', render: (v) => v || '—' },
                    { title: 'Proposed ₹', render: (_, r) => r.next ?? r.input },
                    {
                      title: 'Status',
                      filters: ['Error', 'Change', 'Unchanged'].map((value) => ({
                        text: value,
                        value,
                      })),
                      onFilter: (v, r) =>
                        v === (r.error ? 'Error' : r.changed ? 'Change' : 'Unchanged'),
                      render: (_, r) =>
                        r.error ? (
                          <Typography.Text type="danger">{r.error}</Typography.Text>
                        ) : r.changed ? (
                          'Change'
                        ) : (
                          'Unchanged'
                        ),
                    },
                  ]}
                />
                {review.token && (
                  <div className="pricing-approval">
                    <Checkbox
                      disabled={busy}
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    >
                      I reviewed and approve all {review.count} changes, including other pages.
                    </Checkbox>
                    <Button
                      type="primary"
                      loading={c.isLoading}
                      disabled={!confirmed || busy}
                      onClick={save}
                    >
                      Update {review.count} prices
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

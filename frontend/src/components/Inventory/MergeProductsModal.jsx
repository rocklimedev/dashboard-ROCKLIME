import Loader from '../Common/Loader';
import ModalShell from '../Common/ModalShell';
import './MergeProductsModal.styles.css';
import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Image,
  Input,
  InputNumber,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { toast } from 'sonner';
import {
  useMergeInventoryProductsMutation,
  usePreviewProductMergeMutation,
} from '../../api/inventoryBulkApi';

const money = (value) =>
  value == null
    ? 'Not set'
    : `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export default function MergeProductsModal({ products, onCancel, onMerged }) {
  const [keeperId, setKeeperId] = useState(products[0]?.productId);
  const sourceId = products.find((product) => product.productId !== keeperId)?.productId;
  const [preview, setPreview] = useState(null);
  const [failure, setFailure] = useState(null);
  const [reload, setReload] = useState(0);
  const [stockMode, setStockMode] = useState('keep');
  const [priceMode, setPriceMode] = useState('keep');
  const [quantity, setQuantity] = useState(null);
  const [sellingPrice, setSellingPrice] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [imageMode, setImageMode] = useState('combine');
  const [getPreview, { isLoading: loading }] = usePreviewProductMergeMutation();
  const [merge, { isLoading: merging }] = useMergeInventoryProductsMutation();
  useEffect(() => {
    let active = true;
    const request = getPreview({ keeperId, sourceId });
    request
      .unwrap()
      .then((data) => {
        if (!active) return;
        setPreview(data);
        setQuantity(Number(data.keeper.quantity));
        setSellingPrice(data.keeper.sellingPrice);
        setStockMode('keep');
        setPriceMode('keep');
        setName(data.keeper.name || '');
        setDescription(data.keeper.description || '');
        setImageMode('combine');
      })
      .catch((error) => {
        if (active) setFailure(error?.data?.message || 'Could not load the merge preview.');
      });
    return () => {
      active = false;
      request.abort();
    };
  }, [keeperId, sourceId, reload, getPreview]);
  const finalQuantity = !preview
    ? null
    : stockMode === 'sum'
      ? Number(preview.keeper.quantity) + Number(preview.source.quantity)
      : stockMode === 'source'
        ? Number(preview.source.quantity)
        : stockMode === 'custom'
          ? quantity
          : Number(preview.keeper.quantity);
  const finalPrice = !preview
    ? null
    : priceMode === 'source'
      ? preview.source.sellingPrice
      : priceMode === 'custom'
        ? sellingPrice
        : preview.keeper.sellingPrice;
  const validQuantity =
    Number.isSafeInteger(finalQuantity) && finalQuantity >= 0 && finalQuantity <= 2147483647;
  const validPrice =
    (priceMode === 'keep' && finalPrice == null) ||
    (typeof finalPrice === 'number' &&
      Number.isFinite(finalPrice) &&
      finalPrice >= 0 &&
      finalPrice <= 999999999999);
  const submit = async () => {
    try {
      const result = await merge({
        keeperId,
        sourceId,
        fingerprint: preview.fingerprint,
        stockMode,
        priceMode,
        name,
        description,
        imageMode,
        ...(stockMode === 'custom' ? { quantity } : {}),
        ...(priceMode === 'custom' ? { sellingPrice } : {}),
        note,
      }).unwrap();
      toast.success(result.message);
      onMerged(result);
    } catch (error) {
      setFailure(error?.data?.message || 'Merge failed. Refresh the preview before trying again.');
      setConfirmed(false);
    }
  };
  const downloadPreview = () => {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              ...preview,
              choices: {
                stockMode,
                priceMode,
                finalQuantity,
                finalPrice,
                name,
                description,
                imageMode,
              },
              note,
            },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `product-merge-preview-${keeperId}-${sourceId}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <ModalShell
      open
      title="Merge two products"
      className="product-merge"
      width={950}
      onCancel={() => !merging && onCancel()}
      onOk={submit}
      okText="Merge products"
      confirmLoading={merging}
      okButtonProps={{
        danger: true,
        disabled:
          loading ||
          !preview ||
          preview.blockers.length > 0 ||
          !confirmed ||
          !validQuantity ||
          !validPrice ||
          !name.trim() ||
          !!failure,
      }}
      cancelButtonProps={{ disabled: merging }}
      closable={!merging}
      maskClosable={!merging}
    >
      <h3>1. Choose the product to keep</h3>
      <Typography.Paragraph>
        Brand and company code must match exactly. Different masters and variants are allowed.
        Linked records will point to the product you keep, including quotations, orders, invoices,
        credit notes, dispatches, delivery challans, purchase orders, goods receipts and stock
        records. If both products appear in a document, their lines stay separate with the original
        quantities, prices, discounts and totals. The merge checks for remaining links before
        deleting the other product.
      </Typography.Paragraph>
      {preview?.recounts > 0 && (
        <Alert
          type="warning"
          showIcon
          message={`${preview.recounts} partially counted stock records will need a recount. Original counts are saved in the merge audit.`}
        />
      )}
      {preview?.promote && (
        <Alert
          type="info"
          showIcon
          message={`The kept product will be a top-level master. Variants moving to it: ${preview.childCount}.`}
        />
      )}
      <Space className="merge-toolbar" wrap>
        <Typography.Text strong>Keep product</Typography.Text>
        <Select
          className="merge-keeper"

          value={keeperId}
          disabled={merging}
          onChange={(value) => {
            setKeeperId(value);
            setPreview(null);
            setFailure(null);
            setConfirmed(false);
          }}
          options={products.map((product) => ({
            value: product.productId,
            label: `${product.name} (${product.product_code})`,
          }))}
        />
        <Button
          disabled={loading || merging}
          onClick={() => {
            setReload((value) => value + 1);
            setPreview(null);
            setFailure(null);
            setConfirmed(false);
          }}
        >
          Refresh preview
        </Button>
        <Button disabled={!preview || merging} onClick={downloadPreview}>
          Download preview JSON
        </Button>
      </Space>
      {failure && <Alert className="merge-blocker" type="error" showIcon message={failure} />}
      <Loader loading={loading}>
        {preview && (
          <>
            <Table
              rowKey="productId"
              size="small"
              pagination={false}
              scroll={{ x: 650 }}
              dataSource={[
                { ...preview.keeper, decision: 'Keep' },
                { ...preview.source, decision: 'Remove' },
              ]}
              columns={[
                {
                  title: 'Action',
                  dataIndex: 'decision',
                  render: (action) => (
                    <Tag color={action === 'Keep' ? 'green' : 'red'}>{action}</Tag>
                  ),
                },
                { title: 'Product', dataIndex: 'name' },
                { title: 'Company code', dataIndex: 'companyCode', render: (code) => code || '—' },
                { title: 'Stock', dataIndex: 'quantity' },
                { title: 'Selling price', dataIndex: 'sellingPrice', render: money },
              ]}
            />
            {preview.blockers.map((blocker, index) => (
              <Alert
                className="merge-blocker"
                key={index}
                type="error"
                showIcon
                message={blocker}
              />
            ))}
            <h3>2. Set final product details</h3>
            <div className="merge-fields">
              <Typography.Text strong>Final product name</Typography.Text>
              <Input
                aria-label="Final product name"
                value={name}
                maxLength={255}
                disabled={merging}
                onChange={(event) => {
                  setName(event.target.value);
                  setConfirmed(false);
                }}
              />
              <Button
                disabled={merging}
                onClick={() => {
                  setName(preview.source.name);
                  setConfirmed(false);
                }}
              >
                Use removed product name
              </Button>
              <Typography.Text strong>Final description</Typography.Text>
              <Input.TextArea
                aria-label="Final description"
                value={description}
                maxLength={10000}
                disabled={merging}
                onChange={(event) => {
                  setDescription(event.target.value);
                  setConfirmed(false);
                }}
              />
              <Button
                disabled={merging}
                onClick={() => {
                  setDescription(preview.source.description || '');
                  setConfirmed(false);
                }}
              >
                Use removed product description
              </Button>
              <Typography.Text strong>Final images</Typography.Text>
              <Select
                aria-label="Final images"
                value={imageMode}
                disabled={merging}
                onChange={(value) => {
                  setImageMode(value);
                  setConfirmed(false);
                }}
                options={[
                  { value: 'combine', label: 'Combine both products’ images' },
                  { value: 'keep', label: 'Keep selected product images' },
                  { value: 'source', label: 'Use removed product images' },
                ]}
              />
              <Space wrap>
                {(() => {
                  const list = (value) => {
                    try {
                      const parsed = typeof value === 'string' ? JSON.parse(value) : value;
                      return Array.isArray(parsed) ? parsed : [];
                    } catch {
                      return [];
                    }
                  };
                  const images =
                    imageMode === 'keep'
                      ? list(preview.keeper.images)
                      : imageMode === 'source'
                        ? list(preview.source.images)
                        : [...list(preview.keeper.images), ...list(preview.source.images)];
                  return images.length ? (
                    [...new Set(images)].map((image, index) => (
                      <Image
                        key={index}
                        width={72}
                        height={72}
                        src={typeof image === 'string' ? image : image.url || image.src}
                        alt={`Final product image ${index + 1}`}
                      />
                    ))
                  ) : (
                    <Typography.Text type="secondary">No images</Typography.Text>
                  );
                })()}
              </Space>
            </div>
            <div className="merge-values">
              <Space className="merge-value" wrap>
                <Typography.Text strong>Final stock</Typography.Text>
                <Select
                  className="merge-mode"
                  disabled={merging}
                  value={stockMode}
                  onChange={(value) => {
                    setStockMode(value);
                    setConfirmed(false);
                  }}

                  options={[
                    { value: 'keep', label: 'Keep selected product stock' },
                    { value: 'sum', label: 'Combine both stocks' },
                    { value: 'source', label: 'Use removed product stock' },
                    { value: 'custom', label: 'Enter final stock' },
                  ]}
                />
                {stockMode === 'custom' && (
                  <InputNumber
                    disabled={merging}
                    min={0}
                    max={2147483647}
                    precision={0}
                    value={quantity}
                    onChange={(value) => {
                      setQuantity(value);
                      setConfirmed(false);
                    }}
                  />
                )}
                <Typography.Text strong>{finalQuantity ?? '—'} units</Typography.Text>
              </Space>
              <Space className="merge-value" wrap>
                <Typography.Text strong>Final selling price</Typography.Text>
                <Select
                  className="merge-mode"
                  disabled={merging}
                  value={priceMode}
                  onChange={(value) => {
                    setPriceMode(value);
                    setConfirmed(false);
                  }}

                  options={[
                    { value: 'keep', label: 'Keep selected product price' },
                    { value: 'source', label: 'Use removed product price' },
                    { value: 'custom', label: 'Enter selling price' },
                  ]}
                />
                {priceMode === 'custom' && (
                  <InputNumber
                    disabled={merging}
                    min={0}
                    max={999999999999}
                    precision={2}
                    value={sellingPrice}
                    onChange={(value) => {
                      setSellingPrice(value);
                      setConfirmed(false);
                    }}
                  />
                )}
                <Typography.Text strong>{money(finalPrice)}</Typography.Text>
              </Space>
            </div>
            <h3>3. Review and confirm</h3>
            <Alert
              type="info"
              showIcon
              message={`${preview.historyRecordsToTransfer} inventory history records will move to the kept product. Original history quantities and dates remain recorded. Keywords are combined. Your chosen name, description and images will be saved. The kept product's internal code and conflicting metadata stay; missing metadata is filled from the other product.`}
            />
            <details className="merge-differences">
              <summary>Review {preview.differences.length} product field differences</summary>
              <pre className="merge-json">{JSON.stringify(preview.differences, null, 2)}</pre>
            </details>
            {preview.references.length > 0 && (
              <Table
                size="small"
                rowKey={(row) => `${row.storage}-${row.model}`}
                pagination={false}
                dataSource={preview.references}
                columns={[
                  {
                    title: 'Affected documents and records',
                    dataIndex: 'model',
                    render: (value) =>
                      ({
                        PoItem: 'Purchase order items',
                        FgsItem: 'FGS items',
                        OrderDispatch: 'Dispatches and linked gate passes',
                        StockCount: 'Stock count scope',
                      })[value] || value.replace(/([a-z])([A-Z])/g, '$1 $2'),
                  },
                  { title: 'Count', dataIndex: 'records' },
                  { title: 'Merge action', dataIndex: 'action' },
                ]}
              />
            )}
            <Input.TextArea
              className="merge-note"
              value={note}
              disabled={merging}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
              placeholder="Merge note (optional)"
            />
            <Checkbox
              className="merge-confirm"
              checked={confirmed}
              disabled={merging || preview.blockers.length > 0}
              onChange={(event) => setConfirmed(event.target.checked)}
            >
              I have reviewed the final details, stock and price. Merge and delete the other
              product.
            </Checkbox>
          </>
        )}
      </Loader>
    </ModalShell>
  );
}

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
      <Typography.Paragraph>
        Brand and company code must match exactly. Different masters and variants are allowed.
        Choose the product to keep. The other product will be removed after its supported
        references, inventory history and keywords are transferred. Quotation and order lines keep
        their original quantities, prices and discounts, even when both products appear together.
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
      <Space className="fv2-mergeproductsmodal-23fee5c5f1" wrap>
        <Typography.Text strong>Keep product</Typography.Text>
        <Select
          className="fv2-mergeproductsmodal-29731825d8"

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
      {failure && (
        <Alert
          className="fv2-mergeproductsmodal-23fee5c5f1"
          type="error"
          showIcon
          message={failure}
        />
      )}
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
                { title: 'Action', dataIndex: 'decision' },
                { title: 'Product', dataIndex: 'name' },
                { title: 'Company code', dataIndex: 'companyCode', render: (code) => code || '—' },
                { title: 'Stock', dataIndex: 'quantity' },
                { title: 'Selling price', dataIndex: 'sellingPrice', render: money },
              ]}
            />
            {preview.blockers.map((blocker, index) => (
              <Alert
                className="fv2-mergeproductsmodal-d4e11c3f0a"
                key={index}
                type="error"
                showIcon
                message={blocker}
              />
            ))}
            <Space direction="vertical" className="fv2-mergeproductsmodal-18121d02ea">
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
            </Space>
            <Space className="fv2-mergeproductsmodal-d7639af754" wrap>
              <Typography.Text strong>Final stock</Typography.Text>
              <Select
                className="fv2-mergeproductsmodal-5cb645a539"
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
            <Space className="fv2-mergeproductsmodal-f0f1ac15cf" wrap>
              <Typography.Text strong>Final selling price</Typography.Text>
              <Select
                className="fv2-mergeproductsmodal-5cb645a539"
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
            <Alert
              type="info"
              showIcon
              message={`${preview.historyRecordsToTransfer} inventory history records will move to the kept product. Original history quantities and dates remain recorded. Keywords are combined. Your chosen name, description and images will be saved. The kept product's internal code and conflicting metadata stay; missing metadata is filled from the other product.`}
            />
            <details className="fv2-mergeproductsmodal-76ad9cf060">
              <summary>Review {preview.differences.length} product field differences</summary>
              <pre className="fv2-mergeproductsmodal-9d0dad229b">
                {JSON.stringify(preview.differences, null, 2)}
              </pre>
            </details>
            {preview.references.length > 0 && (
              <Table
                size="small"
                rowKey={(row) => `${row.storage}-${row.model}`}
                pagination={false}
                dataSource={preview.references}
                columns={[
                  {
                    title: 'Records',
                    dataIndex: 'model',
                    render: (value) => value.replace(/([a-z])([A-Z])/g, '$1 $2'),
                  },
                  { title: 'Count', dataIndex: 'records' },
                  { title: 'Merge action', dataIndex: 'action' },
                ]}
              />
            )}
            <Input.TextArea
              className="fv2-mergeproductsmodal-18121d02ea"
              value={note}
              disabled={merging}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
              placeholder="Merge note (optional)"
            />
            <Checkbox
              className="fv2-mergeproductsmodal-18121d02ea"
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

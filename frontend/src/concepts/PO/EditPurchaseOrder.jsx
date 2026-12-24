import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Popconfirm, Select, Skeleton, Space, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { toast } from 'sonner';
import {
  ArrowLeftOutlined,
  PlusOutlined,
  SearchOutlined,
} from '../../components/Common/AppIcons.js';
import { useGetPurchaseOrderByIdQuery, useUpdatePurchaseOrderMutation } from '../../api/poApi';
import { useGetVendorsQuery } from '../../api/vendorApi';
import { useSearchProductsQuery } from '../../api/productApi';
import PurchaseOrderForm from '../../components/POS-NEW/PurchaseOrderForm';
import AddVendorModal from '../../components/POS-NEW/AddVendorModal';
import { catalogPrice, productImage } from '../../components/Quotation/productSyncHelpers';
import './EditPurchaseOrder.css';

const statuses = {
  pending: 'Draft',
  in_negotiation: 'In negotiation',
  confirmed: 'Confirmed',
  partial_delivered: 'Part received',
  delivered: 'Received',
  cancelled: 'Cancelled',
};

function ProductSearch({ items, onAdd }) {
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const { currentData, isFetching, isError } = useSearchProductsQuery(term, { skip: !term });
  const results = Array.isArray(currentData) ? currentData : currentData?.data || [];
  const waiting = query.trim() !== term || isFetching;
  return (
    <Select
      className="po-edit-search"
      aria-label="Add product"
      showSearch
      filterOption={false}
      prefix={<SearchOutlined />}
      placeholder="Add a product by name or code"
      value={null}
      searchValue={query}
      onSearch={setQuery}
      loading={waiting}
      notFoundContent={
        waiting
          ? 'Searching…'
          : !term
            ? 'Type a product name or code'
            : isError
              ? 'Search failed. Try again.'
              : 'No products found'
      }
      options={
        !term || waiting
          ? []
          : results.map((p) => {
              const productId = p.id || p.productId;
              const added = items.some((item) => item.productId === productId);
              const name = p.name || p.productName || 'Unnamed product';
              const productCode = p.product_code || p.productCode || p.code;
              const unitPrice =
                Number(catalogPrice(p) ?? p.unitPrice ?? p.mrp ?? p.sellingPrice) || 0;
              return {
                value: productId,
                disabled: added,
                label: (
                  <div className="po-edit-result">
                    <span>{[productCode, name].filter(Boolean).join(' · ')}</span>
                    <strong>
                      {added
                        ? 'Added'
                        : unitPrice
                          ? '₹' + unitPrice.toLocaleString('en-IN')
                          : 'Enter rate'}
                    </strong>
                  </div>
                ),
                line: {
                  productId,
                  name,
                  productCode,
                  imageUrl: productImage(p),
                  unitPrice,
                  mrp: Number(p.mrp) || unitPrice,
                  quantity: 1,
                  discount: 0,
                  discountType: 'percent',
                },
              };
            })
      }
      onChange={(_, option) => {
        onAdd(option.line);
        setQuery('');
        setTerm('');
      }}
    />
  );
}

function OrderEditor({ po }) {
  const navigate = useNavigate();
  const { data: vendors = [], isLoading } = useGetVendorsQuery();
  const [update, { isLoading: saving }] = useUpdatePurchaseOrderMutation();
  const [addingVendor, setAddingVendor] = useState(false);
  const [draft, setDraft] = useState(() => ({
    vendorId: po.vendorId,
    warehouseId: po.warehouseId,
    vendorRef: po.vendorRef || '',
    expectDeliveryDate: po.expectDeliveryDate?.slice(0, 10) || null,
    freight: Number(po.freight) || 0,
    notes: po.notes || '',
    paymentTerms: po.paymentTerms || '',
    paymentTermsTouched: true,
    deliveryTerms: po.deliveryTerms || '',
    items: (po.items || []).map((item) => ({
      ...item,
      name: item.productName || item.name || item.productCode || item.productId,
    })),
  }));
  const back = () => navigate('/po/' + po.id);
  const save = async () => {
    if (!draft.vendorId || !draft.items.length || saving) return;
    if (draft.items.some((i) => !(Number(i.unitPrice) > 0) || !(Number(i.quantity) > 0)))
      return toast.error('Enter a positive quantity and rate for every product.');
    const {
      vendorId,
      warehouseId,
      expectDeliveryDate,
      vendorRef,
      freight,
      notes,
      paymentTerms,
      deliveryTerms,
      items,
    } = draft;
    try {
      await update({
        id: po.id,
        vendorId,
        warehouseId,
        expectDeliveryDate,
        vendorRef,
        freight,
        notes,
        paymentTerms,
        deliveryTerms,
        items: items.map(({ productId, quantity, unitPrice, mrp, discount, discountType }) => ({
          productId,
          quantity,
          unitPrice,
          mrp,
          discount,
          discountType,
        })),
      }).unwrap();
      toast.success('Purchase order updated');
      back();
    } catch (error) {
      toast.error(error?.data?.message || 'Could not update the purchase order');
    }
  };
  const locked = ['delivered', 'cancelled'].includes(po.status);
  return (
    <>
      <header className="po-edit-header">
        <Button aria-label="Back to purchase order" icon={<ArrowLeftOutlined />} onClick={back} />
        <div className="po-edit-heading">
          <Typography.Title level={3}>Edit purchase order</Typography.Title>
          <Space wrap size={8}>
            <strong>{po.poNumber}</strong>
            {po.orderDate && (
              <Typography.Text type="secondary">
                {dayjs(po.orderDate).format('D MMM YYYY')}
              </Typography.Text>
            )}
            <Tag>{statuses[po.status] || po.status}</Tag>
          </Space>
        </div>
        {!locked && (
          <Space wrap>
            <Button icon={<PlusOutlined />} onClick={() => setAddingVendor(true)}>
              New vendor
            </Button>
            <Popconfirm
              title="Remove all products?"
              description="Vendor and delivery details will stay unchanged."
              onConfirm={() => setDraft((prev) => ({ ...prev, items: [] }))}
              okText="Clear products"
            >
              <Button disabled={!draft.items.length || saving}>Clear products</Button>
            </Popconfirm>
          </Space>
        )}
      </header>
      {locked ? (
        <Alert
          type="info"
          showIcon
          message="Received and cancelled purchase orders cannot be edited."
        />
      ) : (
        <PurchaseOrderForm
          purchaseOrderData={draft}
          setPurchaseOrderData={setDraft}
          selectedVendor={draft.vendorId}
          setSelectedVendor={(vendorId) => setDraft((prev) => ({ ...prev, vendorId }))}
          vendors={vendors}
          isVendorsLoading={isLoading}
          handleCreateDocument={save}
          editor={{
            saving,
            onCancel: back,
            productSearch: (
              <ProductSearch
                items={draft.items}
                onAdd={(line) => setDraft((prev) => ({ ...prev, items: [...prev.items, line] }))}
              />
            ),
          }}
        />
      )}
      <AddVendorModal show={addingVendor} onClose={() => setAddingVendor(false)} />
    </>
  );
}

export default function EditPurchaseOrder() {
  const { id } = useParams();
  const { currentData: po, error } = useGetPurchaseOrderByIdQuery(id);
  return (
    <div className="page-wrapper">
      <div className="content po-edit">
        {error ? (
          <Alert
            type="error"
            showIcon
            message={error.data?.message || 'Could not load purchase order'}
          />
        ) : po ? (
          <OrderEditor key={id} po={po} />
        ) : (
          <Skeleton active paragraph={{ rows: 7 }} />
        )}
      </div>
    </div>
  );
}

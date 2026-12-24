import ModalShell from '../Common/ModalShell';
import './PurchaseOrderForm.styles.css';
// Purchase order checkout uses the same totals as the server and exports.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Col,
  DatePicker,
  Divider,
  Empty,
  Form,
  Image,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { toast } from 'sonner';
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ShopOutlined,
} from '../Common/AppIcons.js';
import dayjs from 'dayjs';
import { poTotals } from '../../utils/poMath';
import { inr } from '../../utils/quotationMath';
import { useUpdateVendorMutation } from '../../api/vendorApi';
import { useGetWarehousesQuery } from '../../api/stockApi';
import { useGetSettingsQuery } from '../../api/settingsApi';

const { Text, Title } = Typography;

function VendorDetailsModal({ vendor, open, onClose }) {
  const [form] = Form.useForm();
  const [save, { isLoading }] = useUpdateVendorMutation();
  useEffect(() => {
    if (open && vendor) form.setFieldsValue(vendor);
  }, [open, vendor, form]);
  return (
    <ModalShell
      open={open}
      title={`Vendor details · ${vendor?.vendorName || ''}`}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Save"
      confirmLoading={isLoading}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={async (v) => {
          try {
            await save({
              id: vendor.id,
              updatedVendor: {
                vendorId: vendor.vendorId,
                vendorName: vendor.vendorName,
                brandId: vendor.brandId,
                brandSlug: vendor.brandSlug,
                ...v,
              },
            }).unwrap();
            toast.success('Vendor saved');
            onClose();
          } catch (e) {
            toast.error(e?.data?.message || 'Could not save');
          }
        }}
      >
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="gstin" label="GSTIN" normalize={(x) => (x || '').toUpperCase().trim()}>
              <Input placeholder="07AABCC1234D1Z5" maxLength={15} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="paymentTerms" label="Usual payment terms">
              <Input placeholder="e.g. 30 days from invoice" />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="address" label="Address">
              <Input.TextArea rows={2} />
            </Form.Item>
          </Col>
          <Col span={9}>
            <Form.Item name="city" label="City">
              <Input />
            </Form.Item>
          </Col>
          <Col span={9}>
            <Form.Item name="state" label="State">
              <Input placeholder="Delhi" />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="pincode" label="PIN">
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="contactPerson" label="Contact person">
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="phone" label="Phone">
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="email" label="Email">
              <Input />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </ModalShell>
  );
}

const PurchaseOrderForm = ({
  purchaseOrderData,
  setPurchaseOrderData,
  selectedVendor,
  setSelectedVendor,
  vendors = [],
  isVendorsLoading = false,
  cartItems = [],
  setActiveTab,
  handleCreateDocument,
  editor,
  cartEditor,
}) => {
  const [editVendor, setEditVendor] = useState(false);
  const { data: whData } = useGetWarehousesQuery();
  const warehouses = whData?.data || [];
  const { data: settingsData } = useGetSettingsQuery();
  const purchase = settingsData?.data?.purchase || {};
  const vendor = (Array.isArray(vendors) ? vendors : []).find(
    (v) => (v.id || v._id) === selectedVendor,
  );
  const set = (patch) => setPurchaseOrderData((prev) => ({ ...prev, ...patch }));

  // cart → PO lines (first time on this tab)
  useEffect(() => {
    if (cartEditor || !cartItems?.length || (purchaseOrderData?.items?.length || 0) > 0) return;
    setPurchaseOrderData((prev) => ({
      ...prev,
      items: cartItems.map((item) => ({
        productId: item.productId || item.id,
        name: item.name || 'Unnamed product',
        quantity: Number(item.quantity) || 1,
        unitPrice: Number(item.price || item.mrp || item.unitPrice || 0),
        mrp: Number(item.mrp || item.price || 0),
        discount: 0,
        discountType: 'percent',
        imageUrl: item.imageUrl || item.images?.[0],
        productCode: item.product_code || item.code || '',
      })),
    }));
  }, [cartEditor, cartItems, purchaseOrderData?.items?.length, setPurchaseOrderData]);

  // vendor's usual payment terms fill in when the vendor is chosen
  useEffect(() => {
    if (vendor && !purchaseOrderData.paymentTermsTouched)
      set({ paymentTerms: vendor.paymentTerms || purchase.paymentTerms || '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendor?.id, purchase.paymentTerms]);

  const { items = [] } = purchaseOrderData;
  const t = useMemo(
    () => poTotals({ items, freight: Number(purchaseOrderData.freight) || 0 }),
    [items, purchaseOrderData.freight],
  );

  const updateItem = (index, patch) =>
    cartEditor
      ? cartEditor.edit(items[index].productId, patch)
      : setPurchaseOrderData((prev) => {
          const next = [...(prev.items || [])];
          next[index] = { ...next[index], ...patch };
          return { ...prev, items: next };
        });
  const removeItem = (index) =>
    cartEditor
      ? cartEditor.remove(items[index].productId)
      : setPurchaseOrderData((prev) => ({
          ...prev,
          items: (prev.items || []).filter((_, i) => i !== index),
        }));

  if (!items.length && !editor) {
    return (
      <Card>
        <Empty description="Add products to the cart first" />
        <Button
          type="primary"
          icon={<ArrowLeftOutlined />}
          onClick={() => setActiveTab?.('cart')}
          block
        >
          Back to cart
        </Button>
      </Card>
    );
  }

  const columns = [
    {
      title: 'Product',
      render: (_, r) => (
        <Space>
          {r.imageUrl ? (
            <Image
              className="fv2-purchaseorderform-86de34ae5a"
              src={r.imageUrl}
              width={38}
              height={38}
              preview={false}
            />
          ) : null}
          <div>
            <div>{r.name}</div>
            {r.productCode && (
              <Text className="fv2-purchaseorderform-292c9c8547" type="secondary">
                {r.productCode}
              </Text>
            )}
          </div>
        </Space>
      ),
    },
    {
      title: 'Qty',
      width: 80,
      render: (_, r, i) => (
        <InputNumber
          className="fv2-purchaseorderform-3aa58f28a5"
          size="small"
          min={1}
          value={r.quantity}
          onChange={(v) => updateItem(i, { quantity: v || 1 })}
        />
      ),
    },
    {
      title: 'Rate (₹)',
      width: 110,
      render: (_, r, i) => (
        <InputNumber
          className="fv2-purchaseorderform-3aa58f28a5"
          size="small"
          min={0}
          value={r.unitPrice}
          onChange={(v) => updateItem(i, { unitPrice: v || 0 })}
        />
      ),
    },
    {
      title: 'Discount',
      width: 140,
      render: (_, r, i) => (
        <Space.Compact size="small">
          <InputNumber
            className="fv2-purchaseorderform-54036d2b87"
            size="small"
            min={0}
            value={r.discount}
            onChange={(v) => updateItem(i, { discount: v || 0 })}
          />
          <Select
            className="fv2-purchaseorderform-2e1c3e3af3"
            size="small"
            value={r.discountType || 'percent'}
            onChange={(v) => updateItem(i, { discountType: v })}

            options={[
              { value: 'percent', label: '%' },
              { value: 'fixed', label: '₹/pc' },
            ]}
          />
        </Space.Compact>
      ),
    },
    {
      title: 'Amount',
      width: 110,
      align: 'right',
      render: (_, r, i) => <Text strong>{inr(t.lines[i]?.net || 0)}</Text>,
    },
    {
      width: 40,
      render: (_, __, i) => (
        <Button
          type="text"
          danger
          size="small"
          icon={<DeleteOutlined />}
          onClick={() => removeItem(i)}
        />
      ),
    },
  ];

  return (
    <Row gutter={16}>
      <Col xs={24} lg={16}>
        <Card className="fv2-purchaseorderform-6443a3ef5a">
          <Title className="fv2-purchaseorderform-7e333f9bc5" level={5}>
            {editor ? 'Order details' : 'Purchase order'}
          </Title>
          <Row gutter={12}>
            <Col xs={24} md={12}>
              <Text strong>Vendor *</Text>
              <Select
                className="fv2-purchaseorderform-0c948f41a6"

                value={selectedVendor || undefined}
                onChange={setSelectedVendor}
                loading={isVendorsLoading}
                showSearch
                optionFilterProp="label"
                placeholder="Choose vendor"
                options={(Array.isArray(vendors) ? vendors : []).map((v) => ({
                  value: v.id || v._id,
                  label: v.vendorName || 'Unnamed vendor',
                }))}
              />
              {vendor && (
                <div className="po-vendor-card">
                  <ShopOutlined />
                  <div className="fv2-purchaseorderform-d8008f948c">
                    <div>
                      {[vendor.address, vendor.city, vendor.state].filter(Boolean).join(', ') || (
                        <Text type="secondary">No address</Text>
                      )}
                    </div>
                    <Text className="fv2-purchaseorderform-292c9c8547" type="secondary">
                      {[vendor.contactPerson, vendor.phone].filter(Boolean).join(' · ')}
                    </Text>
                  </div>
                  <Button
                    size="small"
                    type="link"
                    icon={<EditOutlined />}
                    onClick={() => setEditVendor(true)}
                  >
                    Edit
                  </Button>
                </div>
              )}
            </Col>
            <Col xs={24} md={12}>
              <Text strong>Deliver to</Text>
              <Select
                className="fv2-purchaseorderform-0c948f41a6"

                value={purchaseOrderData.warehouseId || warehouses.find((w) => w.isDefault)?.id}
                onChange={(v) => set({ warehouseId: v })}
                placeholder="Main godown"
                options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
              />
            </Col>
          </Row>

          <Row className="fv2-purchaseorderform-1686e3ee75" gutter={12}>
            <Col xs={24} md={8}>
              <Text strong>Deliver by</Text>
              <DatePicker
                className="fv2-purchaseorderform-0c948f41a6"

                format="D MMM YYYY"
                value={
                  purchaseOrderData.expectDeliveryDate
                    ? dayjs(purchaseOrderData.expectDeliveryDate)
                    : null
                }
                onChange={(d) => set({ expectDeliveryDate: d ? d.format('YYYY-MM-DD') : null })}
                disabledDate={(d) => d && d < dayjs().startOf('day')}
              />
              <Space className="fv2-purchaseorderform-48a7023b1e" size={4}>
                {[3, 7, 15].map((n) => (
                  <Tag
                    className="fv2-purchaseorderform-9f8da327e4"
                    key={n}

                    onClick={() =>
                      set({ expectDeliveryDate: dayjs().add(n, 'day').format('YYYY-MM-DD') })
                    }
                  >
                    +{n} days
                  </Tag>
                ))}
              </Space>
            </Col>
            <Col xs={24} md={8}>
              <Text strong>Vendor's quote / ref no.</Text>
              <Input
                className="fv2-purchaseorderform-48a7023b1e"

                value={purchaseOrderData.vendorRef}
                onChange={(e) => set({ vendorRef: e.target.value })}
                placeholder="e.g. SGT/Q/2391"
              />
            </Col>
            <Col xs={24} md={8}>
              <Text strong>Freight (₹)</Text>
              <InputNumber
                className="fv2-purchaseorderform-0c948f41a6"

                min={0}
                value={purchaseOrderData.freight}
                onChange={(v) => set({ freight: v || 0 })}
                placeholder="0"
              />
            </Col>
            <Col className="fv2-purchaseorderform-045eb70690" xs={24} md={12}>
              <Text strong>Payment terms</Text>
              <Input
                className="fv2-purchaseorderform-48a7023b1e"

                value={purchaseOrderData.paymentTerms}
                onChange={(e) => set({ paymentTerms: e.target.value, paymentTermsTouched: true })}
                placeholder={purchase.paymentTerms}
              />
            </Col>
            <Col className="fv2-purchaseorderform-045eb70690" xs={24} md={12}>
              <Text strong>Delivery terms</Text>
              <Input
                className="fv2-purchaseorderform-48a7023b1e"

                value={purchaseOrderData.deliveryTerms}
                onChange={(e) => set({ deliveryTerms: e.target.value })}
                placeholder={purchase.deliveryTerms}
              />
            </Col>
            <Col className="fv2-purchaseorderform-045eb70690" span={24}>
              <Text strong>Notes for the vendor</Text>
              <Input.TextArea
                className="fv2-purchaseorderform-48a7023b1e"

                rows={2}
                value={purchaseOrderData.notes}
                onChange={(e) => set({ notes: e.target.value })}
                placeholder="Delivery timing, packing, contact at site…"
              />
            </Col>
          </Row>

          <Divider className="fv2-purchaseorderform-2c2d2bbfc7" />
          <Space className="fv2-purchaseorderform-adc2398184" wrap>
            <Text strong>
              {items.length} product{items.length === 1 ? '' : 's'}
            </Text>
          </Space>
          {editor?.productSearch}
          <Table
            size="small"
            columns={columns}
            dataSource={items}
            rowKey={(r, i) => `${r.productId}-${i}`}
            pagination={false}
            scroll={{ x: 720 }}
          />
        </Card>
      </Col>

      <Col xs={24} lg={8}>
        <Card className="fv2-purchaseorderform-b10776d8af" title="Summary">
          {[
            ['Value before discount', t.subTotal],
            ['Discount', -t.discount],
            ['Freight', t.freight],
            ['Round off', t.roundOff],
          ].map(([k, v, bold]) => (
            <div className="fv2-purchaseorderform-72940fe5c2" key={k}>
              <Text strong={bold} type={k === 'Round off' ? 'secondary' : undefined}>
                {k}
              </Text>
              <Text strong={bold} style={{ color: v < 0 ? '#cf1322' : undefined }}>
                {v < 0 ? '− ' : ''}
                {inr(Math.abs(v))}
              </Text>
            </div>
          ))}
          <div className="fv2-purchaseorderform-06b0b6932b">
            <span className="fv2-purchaseorderform-b07967cb30">PO total</span>
            <span className="fv2-purchaseorderform-3747da228f">{inr(t.grandTotal)}</span>
          </div>
          <Button
            className="fv2-purchaseorderform-20d32eac44"
            type="primary"
            block
            size="large"
            icon={<CheckCircleOutlined />}

            loading={editor?.saving || cartEditor?.creating}
            onClick={handleCreateDocument}
            disabled={!selectedVendor || !items.length || cartEditor?.busy}
          >
            {editor ? 'Update purchase order' : 'Create purchase order'}
          </Button>
          <Button
            className="fv2-purchaseorderform-20399d70c5"
            block
            disabled={editor?.saving}
            onClick={editor?.onCancel ?? (() => setActiveTab?.('cart'))}
          >
            {editor ? 'Cancel' : 'Back to cart'}
          </Button>
        </Card>
      </Col>
      <VendorDetailsModal vendor={vendor} open={editVendor} onClose={() => setEditVendor(false)} />
    </Row>
  );
};

export default React.memo(PurchaseOrderForm);

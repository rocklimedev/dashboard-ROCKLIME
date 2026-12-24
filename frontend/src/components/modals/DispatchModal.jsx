import { useNavigate } from 'react-router-dom';
import { useMemo, useRef, useState } from 'react';
import { UploadOutlined, FilePdfOutlined, ReloadOutlined } from '../Common/AppIcons.js';
import { useCreateDispatchMutation, useGetOrderDispatchesQuery } from '../../api/orderApi';
import { useGetOrderStockQuery } from '../../api/stockApi';
import { orderDispatchLines, dispatchSelection } from './dispatchSelection.mjs';
import './DispatchModal.styles.css';
import ModalShell from '../Common/ModalShell';
import '../Orders/QuotationDispatchModal.styles.css';
import {
  Alert,
  Button,
  Card,
  Popconfirm,
  Radio,
  Upload,
  Tag,
  Input,
  InputNumber,
  Select,
  Space,
  Table,
  Typography,
} from 'antd';
import { toast } from 'sonner';
import {
  useCreateQuotationDispatchMutation,
  useGetQuotationDispatchesQuery,
} from '../../api/quotationApi';
import { useGetAllAddressesQuery } from '../../api/addressApi';
import { useGetAllUsersQuery } from '../../api/userApi';
import AddAddress from '../Address/AddAddressModal';
const { Text } = Typography;
const groupsFor = (line) => {
  const locations =
    Array.isArray(line.locations) && line.locations.length ? line.locations : [line];
  return [
    ...new Set(
      locations.map(
        (loc) => [loc.floorName, loc.roomName].filter(Boolean).join(' / ') || 'Unassigned',
      ),
    ),
  ];
};

export function DispatchForm({
  order,
  quotation,
  onClose,
  onSuccess,
  workspace = false,
  draft = {},
}) {
  const navigate = useNavigate();
  const id = quotation?.quotationId;
  const title = quotation
    ? 'Dispatch from ' + (quotation.reference_number || 'quotation')
    : 'Dispatch order #' + order.orderNo;
  const [mode, setMode] = useState(draft.mode ?? (quotation ? 'partial' : 'full'));
  const [partial, setPartial] = useState(draft.partial ?? {});
  const [filter, setFilter] = useState(draft.filter ?? 'all');
  const [group, setGroup] = useState(draft.group);
  const [search, setSearch] = useState(draft.search ?? '');
  const [transport, setTransport] = useState(draft.transport ?? {});
  const [remarks, setRemarks] = useState(draft.remarks ?? '');
  const quoteQuery = useGetQuotationDispatchesQuery(id, {
    skip: !id,
    refetchOnMountOrArgChange: true,
  });
  const orderQuery = useGetOrderDispatchesQuery(order?.id, {
    skip: !order,
    refetchOnMountOrArgChange: true,
  });
  const stockQuery = useGetOrderStockQuery(order?.id, {
    skip: !order,
    refetchOnMountOrArgChange: true,
  });
  const { currentData: data, isFetching, error, refetch } = quotation ? quoteQuery : orderQuery;
  const [create, quoteSave] = useCreateQuotationDispatchMutation();
  const [createDispatch, orderSave] = useCreateDispatchMutation();
  const isLoading = quoteSave.isLoading || orderSave.isLoading;
  const reload = () => {
    refetch();
    if (order) stockQuery.refetch();
  };
  const [invoiceFile, setInvoiceFile] = useState(draft?.invoiceFile ?? null);
  const [gatePassFile, setGatePassFile] = useState(draft?.gatePassFile ?? null);

  // "make" = the ERP makes the document after the dispatch is saved; "upload" = attach a file
  const [invoiceMode, setInvoiceMode] = useState(draft?.invoiceMode ?? 'make');
  const [gatePassMode, setGatePassMode] = useState(draft?.gatePassMode ?? 'make');
  const gatePassReady = gatePassMode === 'make' || Boolean(gatePassFile);
  const invoiceReady = invoiceMode === 'make' || Boolean(invoiceFile);
  const submitting = useRef(false);
  const [orderName, setOrderName] = useState(draft.orderName ?? null);
  const suggestedName = (
    quotation?.document_title?.trim() ||
    quotation?.reference_number ||
    'Quotation order'
  ).slice(0, 250);
  const name = orderName ?? suggestedName;
  const [shipTo, setShipTo] = useState(draft.shipTo ?? null);
  const [assignment, setAssignment] = useState(draft.assignment ?? 'self');
  const [assignedUserId, setAssignedUserId] = useState(draft.assignedUserId ?? null);
  const [addAddressOpen, setAddAddressOpen] = useState(false);
  const activeOrders = (data?.orders || []).filter((order) =>
    [
      'PREPARING',
      'CHECKING',
      'INVOICE',
      'PARTIALLY_DISPATCHED',
      'PARTIALLY_DELIVERED',
      'ONHOLD',
    ].includes(order.status),
  );
  const blocked = ['LOST', 'EXPIRED'].includes(quotation?.status);
  const needsOrder =
    !!quotation &&
    !!data?.lines?.some((line) => line.remaining > 0) &&
    !activeOrders.length &&
    !blocked;
  const { data: addresses = [], isFetching: loadingAddresses } = useGetAllAddressesQuery(
    undefined,
    { skip: !needsOrder },
  );
  const { data: usersData, isFetching: loadingUsers } = useGetAllUsersQuery(undefined, {
    skip: !needsOrder || assignment !== 'user',
  });
  const customerAddresses = addresses.filter(
    (address) => address.customerId === quotation?.customerId,
  );
  const lastShipment = data?.dispatches?.reduce(
    (last, shipment) =>
      !last || new Date(shipment.dispatchDate) > new Date(last.dispatchDate) ? shipment : last,
    null,
  );
  const previousTransport = Object.fromEntries(
    ['vehicleNo', 'driverName', 'driverPhone', 'carrier']
      .filter((field) => lastShipment?.[field])
      .map((field) => [field, lastShipment[field]]),
  );
  const lines = useMemo(
    () =>
      quotation
        ? data?.lines || []
        : orderDispatchLines(
            order.products || [],
            data?.dispatches || [],
            stockQuery.currentData?.lines || [],
          ),
    [quotation, order, data, stockQuery.currentData],
  );
  const quantities = dispatchSelection(lines, mode, partial);
  const full = mode === 'full';
  const groups = [...new Set(lines.flatMap(groupsFor))];
  const shown = lines.filter(
    (line) =>
      (filter !== 'pending' || line.remaining > 0) &&
      (filter !== 'selected' || quantities[line.sourceLineKey] > 0) &&
      (!group || groupsFor(line).includes(group)) &&
      [line.name, line.companyCode, line.productCode, line.productId]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const setQuantity = (line, value) =>
    setPartial((previous) => ({
      ...previous,
      [line.sourceLineKey]: Math.max(0, Math.min(line.remaining, Number(value) || 0)),
    }));
  const handleInvoiceBeforeUpload = (file) => {
    setInvoiceFile(file);

    return false;
  };

  const handleInvoiceRemove = () => {
    setInvoiceFile(null);
  };

  // ------------------------------------------------------------
  // Gate pass upload
  // ------------------------------------------------------------

  const handleGatePassBeforeUpload = (file) => {
    setGatePassFile(file);

    return false;
  };

  const handleGatePassRemove = () => {
    setGatePassFile(null);
  };
  const documentsReady = !!quotation || (invoiceReady && gatePassReady);
  const complete = !!data && !lines.some((line) => line.remaining > 0);
  const total = Object.values(quantities).reduce((sum, n) => sum + n, 0);
  const disabled =
    blocked || !data || !total || !documentsReady || isFetching || !!error || complete || isLoading;
  const submitText =
    (needsOrder ? 'Create order and dispatch' : full ? 'Dispatch all' : 'Dispatch selected') +
    ' (' +
    total +
    ')';
  const goToWorkspace = () => {
    const params = quotation ? { quotationId: id } : { orderId: order.id };
    navigate('/orders/dispatch/create?' + new URLSearchParams(params), {
      state: {
        dispatchDraft: {
          ...params,
          mode,
          partial,
          group,
          search,
          filter,
          transport,
          remarks,
          orderName,
          shipTo,
          assignment,
          assignedUserId,
          invoiceMode,
          gatePassMode,
          invoiceFile,
          gatePassFile,
        },
      },
    });
  };
  async function sendOrder(items) {
    const formData = new FormData();
    formData.append(
      'items',
      JSON.stringify(items.map(({ productId, quantity }) => ({ productId, quantity }))),
    );
    const fields = {
      ...transport,
      transporter: transport.carrier,
      lrNumber: transport.trackingNumber,
      remarks,
    };
    for (const [key, value] of Object.entries(fields))
      if (value?.trim()) formData.append(key, value.trim());
    if (invoiceMode === 'make') formData.append('makeInvoice', '1');
    else formData.append('invoice', invoiceFile);
    if (gatePassMode === 'make') formData.append('makeGatePass', '1');
    else formData.append('gatePass', gatePassFile);
    return createDispatch({ orderId: order.id, formData }).unwrap();
  }
  const submit = async () => {
    if (submitting.current || disabled) return;
    const eway = transport.ewayBillNo?.replace(/\s/g, '');
    if (eway && !/^\d{12}$/.test(eway)) return toast.error('E-way bill number must be 12 digits');
    const items = lines
      .filter((line) => quantities[line.sourceLineKey] > 0)
      .map((line) => ({
        sourceLineKey: line.sourceLineKey,
        productId: line.productId,
        quantity: quantities[line.sourceLineKey],
      }));
    if (!items.length) return toast.error('Select products and enter dispatch quantities.');
    if (needsOrder && !name.trim()) return toast.error('Enter an order name.');
    if (needsOrder && !(shipTo || quotation?.shipTo))
      return toast.error('Select a shipping address.');
    if (needsOrder && assignment === 'user' && !assignedUserId)
      return toast.error('Select a user for assignment.');
    submitting.current = true;
    try {
      const result = quotation
        ? await create({
            id,
            items,
            ...transport,
            remarks,
            ...(needsOrder
              ? {
                  orderName: name.trim(),
                  shipTo: shipTo || quotation?.shipTo,
                  assignedUserId: assignment === 'user' ? assignedUserId : null,
                }
              : {}),
          }).unwrap()
        : await sendOrder(items);
      toast.success('Dispatch recorded');
      if (result?.invoice) toast.success('Invoice ' + result.invoice.invoiceNo);
      if (result?.note) toast.info(result.note);
      if (!workspace) onClose();
      onSuccess?.(result);
    } catch (e) {
      toast.error(e?.data?.message || 'Could not record dispatch');
      reload();
    } finally {
      submitting.current = false;
    }
  };
  const content = (
    <>
      <Space wrap className="mb-3">
        <Radio.Group
          value={mode}
          onChange={(e) => setMode(e.target.value)}
          optionType="button"
          buttonStyle="solid"
          options={[
            { value: 'full', label: 'Full Dispatch' },
            { value: 'partial', label: 'Partial Dispatch' },
          ]}
        />
        <Button
          onClick={reload}
          loading={isFetching || stockQuery.isFetching}
          disabled={isLoading}
          icon={<ReloadOutlined />}
        >
          Reload
        </Button>
        {!workspace && (quotation ? lines.length : order.products?.length) > 10 && (
          <Button type="primary" disabled={isLoading} onClick={goToWorkspace}>
            Go to workspace
          </Button>
        )}
      </Space>
      {error && (
        <Alert
          type="error"
          message="Could not load remaining quantities. Reload before dispatching."
        />
      )}
      {blocked && <Alert type="warning" message="Reopen this quotation before dispatching." />}
      {complete && <Alert type="info" message="No remaining products to dispatch." />}
      {quotation && (
        <>
          {!!activeOrders.length && !data.fullyDispatched && (
            <Alert
              type="success"
              showIcon
              message={
                'Using linked ' +
                (activeOrders.length === 1 ? 'order ' : 'orders ') +
                activeOrders
                  .map((order) => [order.orderNo, order.description].filter(Boolean).join(' - '))
                  .join(', ')
              }
              description="Previously dispatched quantities are included below."
            />
          )}
          {needsOrder && !isFetching && (
            <div className="row g-2 fv2-quotationdispatchmodal-3bebb7f9d7">
              <div className="col-md-6">
                <label htmlFor="dispatch-order-name">Order name</label>
                <Input
                  id="dispatch-order-name"
                  maxLength={250}
                  value={name}
                  onChange={(e) => setOrderName(e.target.value)}
                  placeholder={quotation?.document_title || 'Enter order name'}
                />
              </div>
              <div className="col-md-6">
                <label htmlFor="dispatch-ship-to">Shipping address</label>
                <Select
                  className="fv2-quotationdispatchmodal-7b7c45edfd"
                  id="dispatch-ship-to"

                  loading={loadingAddresses}
                  value={shipTo || quotation?.shipTo || undefined}
                  onChange={setShipTo}
                  placeholder="Select shipping address"
                  options={customerAddresses.map((address) => ({
                    value: address.addressId,
                    label: [address.street, address.city, address.state, address.postalCode]
                      .filter(Boolean)
                      .join(', '),
                  }))}
                />
                <Button type="link" onClick={() => setAddAddressOpen(true)}>
                  Add shipping address
                </Button>
              </div>
              <div className="col-md-6">
                <label htmlFor="dispatch-assignment">Assign order</label>
                <Select
                  className="fv2-quotationdispatchmodal-7b7c45edfd"
                  id="dispatch-assignment"

                  value={assignment}
                  onChange={setAssignment}
                  options={[
                    { value: 'self', label: 'Assign to me' },
                    { value: 'user', label: 'Choose a user' },
                  ]}
                />
              </div>
              {assignment === 'user' && (
                <div className="col-md-6">
                  <label htmlFor="dispatch-assigned-user">Assigned user</label>
                  <Select
                    className="fv2-quotationdispatchmodal-7b7c45edfd"
                    id="dispatch-assigned-user"

                    showSearch
                    optionFilterProp="label"
                    loading={loadingUsers}
                    value={assignedUserId}
                    onChange={setAssignedUserId}
                    options={(usersData?.users || [])
                      .filter((user) => user.status !== false)
                      .map((user) => ({ value: user.userId, label: user.name || user.username }))}
                  />
                </div>
              )}
              <div className="col-12">
                <Text type="secondary">
                  The order is created automatically from this quotation when you confirm the
                  dispatch.
                </Text>
              </div>
            </div>
          )}
          {addAddressOpen && (
            <AddAddress
              visible
              selectedCustomer={quotation?.customerId}
              onClose={() => setAddAddressOpen(false)}
              onSave={(addressId) => {
                setShipTo(addressId);
                setAddAddressOpen(false);
              }}
            />
          )}
        </>
      )}
      {!blocked && !complete && (
        <>
          <Alert
            type="info"
            showIcon
            className="mb-2"
            message={
              full
                ? 'Full dispatch includes all remaining units, including hidden rows.'
                : 'Select products and quantities. Filters keep your selections on hidden rows.'
            }
          />
          <Space className="fv2-quotationdispatchmodal-4030a5e22b" wrap>
            <Input.Search
              allowClear
              aria-label="Search dispatch products"
              placeholder="Find product or code"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Select
              aria-label="Filter products"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All products' },
                { value: 'pending', label: 'Pending' },
                { value: 'selected', label: 'Selected' },
              ]}
            />
            {groups.some((g) => g !== 'Unassigned') && (
              <Select
                className="fv2-quotationdispatchmodal-b4c09d8e44"
                placeholder="Floor / room group"
                allowClear

                value={group}
                onChange={setGroup}
                options={groups.map((value) => ({ value, label: value }))}
              />
            )}
            {!full && (
              <>
                {' '}
                <Button
                  onClick={() =>
                    setPartial((previous) => ({
                      ...previous,
                      ...Object.fromEntries(
                        shown.map((line) => [line.sourceLineKey, line.remaining]),
                      ),
                    }))
                  }
                >
                  Select visible products
                </Button>
                <Button onClick={() => setPartial({})}>Clear selection</Button>
              </>
            )}
            <Text>
              {shown.length} of {lines.length} products · {total} units selected
            </Text>
          </Space>
          <Table
            rowKey="sourceLineKey"
            size="small"
            loading={isFetching}
            dataSource={shown}
            pagination={false}
            scroll={{ y: workspace ? '50vh' : 350, x: 940 }}
            rowSelection={
              full
                ? undefined
                : {
                    selectedRowKeys: lines
                      .filter((line) => quantities[line.sourceLineKey] > 0)
                      .map((line) => line.sourceLineKey),
                    getCheckboxProps: (line) => ({ disabled: !line.remaining }),
                    onSelect: (line, selected) => setQuantity(line, selected ? line.remaining : 0),
                    onSelectAll: (selected, selectedRows, changedRows) =>
                      setPartial((previous) => ({
                        ...previous,
                        ...Object.fromEntries(
                          changedRows.map((line) => [
                            line.sourceLineKey,
                            selected ? line.remaining : 0,
                          ]),
                        ),
                      })),
                  }
            }
            columns={[
              {
                title: 'Product',
                render: (_, line) => (
                  <>
                    <Text strong>{line.name}</Text>
                    <div>
                      <Text type="secondary">
                        {[line.companyCode, line.productCode].filter(Boolean).join(' · ')}
                      </Text>
                    </div>
                    <small>{groupsFor(line).join(', ')}</small>
                  </>
                ),
              },
              { title: quotation ? 'Quoted' : 'Ordered', dataIndex: 'quantity', width: 80 },
              { title: 'Dispatched', dataIndex: 'dispatched', width: 100 },
              { title: 'Remaining', dataIndex: 'remaining', width: 90 },
              {
                title: quotation ? 'Free stock' : 'Available qty',
                dataIndex: 'availableQuantity',
                width: 120,
                render: (value, line) =>
                  stockQuery.isFetching ? (
                    'Checking…'
                  ) : value == null ? (
                    'Unknown'
                  ) : (
                    <Tag color={value < line.remaining ? 'orange' : 'green'}>{value}</Tag>
                  ),
              },
              {
                title: 'Dispatch quantity',
                width: 150,
                render: (_, line) => (
                  <InputNumber
                    aria-label={'Dispatch quantity for ' + line.name}
                    min={0}
                    max={line.remaining}
                    precision={0}
                    disabled={full || !line.remaining}
                    value={quantities[line.sourceLineKey] || 0}
                    onChange={(value) => setQuantity(line, value)}
                  />
                ),
              },
            ]}
          />
          {!!Object.keys(previousTransport).length && !complete && (
            <Button
              size="small"
              className="mt-2"
              disabled={isFetching || isLoading}
              onClick={() => setTransport((current) => ({ ...previousTransport, ...current }))}
            >
              Use previous vehicle and driver details
            </Button>
          )}
          <div className="row g-2 fv2-quotationdispatchmodal-cb0e59cd25">
            {[
              ['vehicleNo', 'Vehicle number'],
              ['driverName', 'Driver name'],
              ['driverPhone', 'Driver phone'],
              ['carrier', 'Carrier / transporter'],
              ['trackingNumber', 'Tracking / LR number'],
              ['ewayBillNo', 'E-way bill (12 digits)'],
            ].map(([key, label]) => (
              <div className="col-md-4" key={key}>
                <Input
                  placeholder={label}
                  aria-label={label}
                  value={transport[key] || ''}
                  onChange={(e) =>
                    setTransport((previous) => ({ ...previous, [key]: e.target.value }))
                  }
                />
              </div>
            ))}
            <div className="col-12">
              <Input.TextArea
                placeholder="Dispatch remarks"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </div>
          </div>
          {quotation ? (
            <Text type="secondary">
              Fixed quotation charges and discounts are allocated to the selected goods
              proportionately. This creates the dispatch document. GST invoices remain available
              through the order invoice workflow.
            </Text>
          ) : (
            <>
              <div className="fv2-dispatchmodal-b54871c723">
                <div className="fw-semibold mb-2">Invoice for this dispatch</div>
                <Radio.Group
                  value={invoiceMode}
                  onChange={(e) => setInvoiceMode(e.target.value)}
                  options={[
                    { value: 'make', label: 'Make the GST invoice in the ERP' },
                    { value: 'upload', label: 'Upload an invoice made elsewhere' },
                  ]}
                />
                {invoiceMode === 'make' ? (
                  <div className="text-muted small mt-1">
                    Numbered automatically (CM/26-27/…), at the order's prices, with HSN and
                    CGST/SGST or IGST. If these pieces are already on an invoice, the dispatch is
                    linked to it.
                  </div>
                ) : (
                  <div className="mt-2">
                    <Upload
                      beforeUpload={handleInvoiceBeforeUpload}
                      onRemove={handleInvoiceRemove}
                      maxCount={1}
                      accept=".pdf,.png,.jpg,.jpeg"
                    >
                      <Button icon={<FilePdfOutlined />}>Upload invoice</Button>
                    </Upload>
                    {invoiceFile && (
                      <div className="text-muted small mt-2">
                        Selected invoice: <strong>{invoiceFile.name}</strong>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="fv2-dispatchmodal-b54871c723">
                <div className="fw-semibold mb-2">Gate pass</div>
                <Radio.Group
                  value={gatePassMode}
                  onChange={(e) => setGatePassMode(e.target.value)}
                  options={[
                    { value: 'make', label: 'Make the gate pass in the ERP' },
                    { value: 'upload', label: 'Upload a signed gate pass' },
                  ]}
                />
                {gatePassMode === 'upload' && (
                  <div className="mt-2">
                    <Upload
                      beforeUpload={handleGatePassBeforeUpload}
                      onRemove={handleGatePassRemove}
                      maxCount={1}
                      accept=".pdf,.png,.jpg,.jpeg"
                    >
                      <Button icon={<UploadOutlined />}>Upload gate pass</Button>
                    </Upload>
                    {gatePassFile && (
                      <div className="text-muted small mt-2">
                        Selected gate pass: <strong>{gatePassFile.name}</strong>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {!documentsReady && (
                <Alert
                  type="warning"
                  message="Attach the required documents or choose automatic generation."
                />
              )}
            </>
          )}
        </>
      )}
    </>
  );
  const submitProps = { loading: isLoading, disabled };
  if (workspace)
    return (
      <Card
        title={title}
        extra={
          <Popconfirm
            title="Leave this dispatch?"
            description="Unsaved changes will be cleared."
            onConfirm={onClose}
          >
            <Button disabled={isLoading}>{quotation ? 'Change quotation' : 'Change order'}</Button>
          </Popconfirm>
        }
      >
        {content}
        <div className="d-flex justify-content-end border-top mt-3 pt-3">
          <Button type="primary" {...submitProps} onClick={submit}>
            {submitText}
          </Button>
        </div>
      </Card>
    );
  return (
    <ModalShell
      title={title}
      open
      width={1050}
      onCancel={onClose}
      onOk={submit}
      okText={submitText}
      okButtonProps={submitProps}
      confirmLoading={isLoading}
      cancelButtonProps={{ disabled: isLoading }}
      closable={!isLoading}
      maskClosable={!isLoading}
      keyboard={!isLoading}
    >
      {content}
    </ModalShell>
  );
}
export default function DispatchModal({ visible, open, order, quotation, ...props }) {
  if (!(visible ?? open) || Boolean(order?.id) === Boolean(quotation?.quotationId)) return null;
  return (
    <DispatchForm
      key={quotation ? 'quote-' + quotation.quotationId : 'order-' + order.id}
      order={order}
      quotation={quotation}
      {...props}
    />
  );
}

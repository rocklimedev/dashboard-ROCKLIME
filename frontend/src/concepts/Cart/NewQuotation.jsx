import './NewQuotation.styles.css';
// src/pages/quotations/NewQuotation.jsx
import React, { useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Select } from 'antd';
import { toast } from 'sonner';
import { PlusOutlined, EyeOutlined } from '../../components/Common/AppIcons.js';
import { v4 as uuidv4 } from 'uuid';
import moment from 'moment';

import CreateProductModal from '../../components/modals/CreateProductModal';
import { quotationLine } from '../../components/Quotation/quoteCartEdits';
import CartLayout from './CartLayout';
import QuotationForm from '../../components/POS-NEW/QuotationForm';
import DraftPdfPreview from '../../components/Quotation/DraftPdfPreview';
import AddAddress from '../../components/Address/AddAddressModal';
import AddCustomerModal from '../../components/Customers/AddCustomerModal';

import { useCreateQuotationMutation } from '../../api/quotationApi';
import { useGetCustomersQuery } from '../../api/customerApi';
import { useGetAllAddressesQuery } from '../../api/addressApi';
import { useAuth } from '../../context/AuthContext';
import QuotationWorkspace from './QuotationWorkspace';

const buildFloorsFromProducts = (products) => {
  const floorMap = new Map();

  products.forEach((item) => {
    const locationList =
      Array.isArray(item.locations) && item.locations.length > 0
        ? item.locations
        : item.floorId
          ? [
              {
                floorId: item.floorId,
                floorName: item.floorName,
                roomId: item.roomId,
                roomName: item.roomName,
              },
            ]
          : [];

    locationList.forEach((loc) => {
      if (!loc.floorId) return;

      if (!floorMap.has(loc.floorId)) {
        floorMap.set(loc.floorId, {
          floorId: loc.floorId,
          floorName: loc.floorName || `Floor ${loc.floorId}`,
          sortOrder: Number(loc.floorSortOrder ?? floorMap.size),
          rooms: [],
        });
      }
      const floor = floorMap.get(loc.floorId);

      if (loc.roomId) {
        let room = floor.rooms.find((r) => r.roomId === loc.roomId);
        if (!room) {
          room = {
            roomId: loc.roomId,
            roomName: loc.roomName || 'Unnamed Room',
            sortOrder: Number(loc.roomSortOrder ?? floor.rooms.length),
            type: loc.roomType || 'other',
          };
          floor.rooms.push(room);
        }
      }
    });
  });

  return Array.from(floorMap.values())
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((floor) => ({
      ...floor,
      rooms: floor.rooms.sort((a, b) => a.sortOrder - b.sortOrder),
    }));
};

const NewQuotation = ({ workspace, active, onAction, busy }) => {
  const navigate = useNavigate();
  const { auth } = useAuth();
  const initial = active.snapshot?.parent || {};

  const orderCart = active.documentType === 'order';
  const [createQuotation, { isLoading: creating }] = useCreateQuotationMutation();
  const legacy = orderCart ? initial.orderData : null;

  // ==================== MODAL STATES ====================
  const [showCreateProductModal, setShowCreateProductModal] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [showAddAddressModal, setShowAddAddressModal] = useState(false);
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);

  // ==================== MAIN STATE ====================
  const [quotationData, setQuotationData] = useState({
    quotationDate: new Date().toISOString().split('T')[0],
    dueDate: '',
    shipTo: null,
    floors: [],
    signatureName: 'CM TRADING CO',
    signatureImage: '',
    discountType: 'fixed',
    discountAmount: '',
    followupDates: [],
    ...(legacy && {
      shipTo: legacy.shipTo,
      discountAmount: legacy.extraDiscount,
      discountType: legacy.extraDiscountType,
      dueDate: legacy.dueDate,
      followupDates: legacy.followupDates,
    }),
    ...initial.quotationData,
    discountMode: 'advanced',
  });

  // opened from a CRM deal: /cart/quotation?customer=…&deal=…
  const [searchParams] = useSearchParams();
  const dealId = initial.dealId || searchParams.get('deal');
  const [selectedCustomer, setSelectedCustomer] = useState(
    () => initial.selectedCustomer || legacy?.createdFor || searchParams.get('customer') || '',
  );
  const [useBillingAddress, setUseBillingAddress] = useState(initial.useBillingAddress || false);
  const [billingAddressId, setBillingAddressId] = useState(initial.billingAddressId || null);

  // ==================== DATA FETCHING ====================
  const { data: customersData } = useGetCustomersQuery({ limit: 10000 });
  const { data: addressesData, refetch: refetchAddresses } = useGetAllAddressesQuery(
    selectedCustomer || undefined,
    {
      skip: !selectedCustomer,
    },
  );

  const customers = customersData?.data || [];
  const customerOptions = useMemo(
    () =>
      (customersData?.data || []).map((c) => ({
        value: c.customerId,
        label: [c.name || c.companyName || 'Customer', c.mobileNumber].filter(Boolean).join(' / '),
        search: [c.name, c.companyName, c.mobileNumber].join(' ').toLowerCase(),
      })),
    [customersData],
  );
  const changeCustomer = (id) => {
    if (id === selectedCustomer) return;
    setSelectedCustomer(id);
    setBillingAddressId(null);
    setUseBillingAddress(false);
    setQuotationData((prev) => ({ ...prev, shipTo: null }));
  };
  const addresses = addressesData || [];

  const draftData = useMemo(
    () => ({ quotationData, selectedCustomer, useBillingAddress, billingAddressId, dealId }),
    [quotationData, selectedCustomer, useBillingAddress, billingAddressId, dealId],
  );
  // ==================== QUOTATION DATA CHANGE ====================
  // Shared by both the Checkout form (QuotationForm) and the Cart tab's
  // Site Layout section (CartTab), since floors now live/render there.
  const handleQuotationChange = (key, value) =>
    setQuotationData((prev) => ({ ...prev, [key]: value }));

  // ==================== CREATE QUOTATION ====================
  // One payload for saving and for the PDF preview
  const buildQuotationPayload = (layoutProps = {}) => {
    const {
      payloadCartItems = [],
      shipping = 0,
      gst = 0,
      itemDiscounts = {},
      itemDiscountTypes = {},
      itemTaxes = {},
    } = layoutProps;

    if (!selectedCustomer) return { error: 'Please select a customer.' };
    if (payloadCartItems.length === 0) return { error: 'Cart is empty.' };

    // Shipping Address Logic
    let finalShipTo = quotationData.shipTo;
    if (useBillingAddress && billingAddressId) {
      finalShipTo = billingAddressId;
    }

    // Floors
    let finalFloors = quotationData.floors || [];
    if (finalFloors.length === 0) {
      const hasLocation = payloadCartItems.some((item) => item.floorId || item.roomId);
      if (hasLocation) finalFloors = buildFloorsFromProducts(payloadCartItems);
    }

    // Enrich Items for Payload
    if (quotationData.discountMode === 'advanced' && !quotationData.gstBasis) {
      return { error: 'Choose GST inclusive or exclusive for advanced discounting' };
    }
    const enrichedItems = payloadCartItems.map((item, index) => {
      const productId = item.productId || item.id;
      const isOption =
        Boolean(item.isOption) ||
        Boolean(item.isOptionFor) ||
        Boolean(item.optionType && item.optionType !== 'main');

      return {
        ...quotationLine({ ...item, productId }, itemDiscounts, itemDiscountTypes),
        productId,
        priority: Number(item.priority ?? index),

        isOption: isOption,
        optionType: item.optionType || null,
        isOptionFor: isOption ? item.parentProductId || item.isOptionFor : null,
        parentProductId: item.parentProductId || item.isOptionFor || null,

        tax: Number(itemTaxes[productId] || 0),
      };
    });

    const quotationPayload = {
      quotationId: uuidv4(),
      document_title:
        quotationData.documentTitle ||
        `${
          customers.find((c) => c.customerId === selectedCustomer)?.name || 'Customer'
        } - ${moment().format('DD-MM-YYYY')}`,

      quotation_date: quotationData.quotationDate || moment().format('YYYY-MM-DD'),
      due_date: quotationData.dueDate || null,

      customerId: selectedCustomer,
      ...(dealId ? { dealId } : {}),
      shipTo: finalShipTo || null,

      extraDiscount: Number(quotationData.discountAmount) || 0,
      extraDiscountType: quotationData.discountType || 'fixed',

      shippingAmount: Number(shipping) || 0,
      discountMode: 'advanced',
      gstBasis: quotationData.gstBasis ?? null,
      gstInclusive: quotationData.gstBasis === 'inclusive',
      gst: gst === '' || gst == null ? null : Number(gst),
      miscellaneousChargeItems: quotationData.miscellaneousChargeItems || [],
      additionalDiscount: Number(quotationData.additionalDiscount) || 0,
      flatPrice: quotationData.flatPrice ?? null,

      signature_name: quotationData.signatureName ?? 'CM TRADING CO',
      signature_image: quotationData.signatureImage || '',

      floors: finalFloors,
      products: enrichedItems,
      followupDates: quotationData.followupDates?.filter(Boolean) || [],
      createdBy: auth?.user?.userId,
    };
    return { payload: quotationPayload };
  };

  const handleCreateQuotation = async (layoutProps = {}) => {
    const { payload: quotationPayload, error } = buildQuotationPayload(layoutProps);
    if (error) return toast.error(error);
    try {
      const result = await createQuotation(quotationPayload).unwrap();
      toast.success(
        `Quotation created successfully!${
          result.quotation?.reference_number ? ` Ref: ${result.quotation.reference_number}` : ''
        }`,
      );

      try {
        await onAction('complete', undefined, workspace.activeId, {
          claimedProductIds: quotationPayload.products.map((item) => item.productId || item.id),
        });
      } catch {
        toast.warning(
          'Quotation created, but its cart could not be removed. Refresh before reusing this draft.',
        );
      }
      if (orderCart) {
        const id = result.quotation?.quotationId || quotationPayload.quotationId;
        navigate('/orders/dispatch/create?quotationId=' + encodeURIComponent(id));
        return;
      }
      if (dealId) {
        const quotationId = result.quotation?.quotationId || quotationPayload.quotationId;
        navigate(`/quotation/${quotationId}`);
        return;
      }
      navigate('/quotations/list');
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to create quotation.');
    }
  };

  // ==================== OTHER HANDLERS ====================
  const handleAddCustomer = () => setShowAddCustomerModal(true);
  const handleCustomerSave = (newCustomer) => {
    changeCustomer(newCustomer.customerId || '');
    setShowAddCustomerModal(false);
    toast.success('Customer created successfully');
  };

  const handleAddAddress = () => setShowAddAddressModal(true);
  const handleAddressSave = (addressId) => {
    setQuotationData((prev) => ({ ...prev, shipTo: addressId }));
    setShowAddAddressModal(false);
    refetchAddresses();
    toast.success('Address added successfully');
  };

  const handleProductCreated = (newProduct) => {
    toast.success(`Product "${newProduct.name}" created successfully!`);
  };

  return (
    <>
      <fieldset className="fv2-newquotation-6dc7b339c3" disabled={busy || creating}>
        <CartLayout
          quotationData={quotationData}
          renderToolbar={({ localCartItems, setActiveTab }) => (
            <>
              <Select
                className="quote-customer"
                aria-label="Quotation customer"
                showSearch
                placeholder="Select customer"
                options={customerOptions}
                filterOption={(q, o) => o.search.includes(q.toLowerCase())}
                value={selectedCustomer || undefined}
                onChange={changeCustomer}
              />
              <Button
                onClick={() =>
                  localCartItems.length ? setActiveTab('checkout') : handleAddCustomer()
                }
              >
                {localCartItems.length ? 'Customer & site' : 'New customer'}
              </Button>
              <Button
                disabled={!localCartItems.length}
                icon={<EyeOutlined />}
                onClick={() => setPreviewVisible(true)}
              >
                Preview
              </Button>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => setActiveTab('catalog')}
              >
                Add products
              </Button>
            </>
          )}
          onAddOptional={() => setShowCreateProductModal(true)}
          renderPreview={(layoutProps) => (
            <DraftPdfPreview
              open={previewVisible}
              onClose={() => setPreviewVisible(false)}
              getDraft={() => buildQuotationPayload(layoutProps)}
            />
          )}
          quotationSite={{
            customerId: selectedCustomer,
            shipTo: useBillingAddress && billingAddressId ? billingAddressId : quotationData.shipTo,
          }}
          handleQuotationChange={handleQuotationChange}
          draftWorkspace={{ workspace, active, onAction, busy: busy || creating, parent: draftData, customers }}
        >
          {(layoutProps) => (
            <>
              <QuotationForm
                orderCart={orderCart}
                creating={creating}
                {...layoutProps}
                quotationData={quotationData}
                handleQuotationChange={handleQuotationChange}
                selectedCustomer={selectedCustomer}
                setSelectedCustomer={changeCustomer}
                customers={customers}
                addresses={addresses}
                useBillingAddress={useBillingAddress}
                setUseBillingAddress={setUseBillingAddress}
                setBillingAddressId={setBillingAddressId}
                billingAddressId={billingAddressId}
                setPreviewVisible={setPreviewVisible}
                handleAddCustomer={handleAddCustomer}
                handleAddAddress={handleAddAddress}
                handleCreateDocument={handleCreateQuotation}
                itemDiscounts={layoutProps.itemDiscounts}
                itemDiscountTypes={layoutProps.itemDiscountTypes}
                itemTaxes={layoutProps.itemTaxes}
                handleClearCart={layoutProps.handleClearCart}
              />
            </>
          )}
        </CartLayout>
      </fieldset>

      {/* Modals */}
      <CreateProductModal
        open={showCreateProductModal}
        onClose={() => setShowCreateProductModal(false)}
        onSuccess={handleProductCreated}
      />

      {showAddAddressModal && (
        <AddAddress
          visible={true}
          onClose={() => setShowAddAddressModal(false)}
          onSave={handleAddressSave}
          selectedCustomer={selectedCustomer}
        />
      )}

      {showAddCustomerModal && (
        <AddCustomerModal
          visible={showAddCustomerModal}
          onClose={() => setShowAddCustomerModal(false)}
          onSave={handleCustomerSave}
        />
      )}
    </>
  );
};

export default function MultipleQuotationCarts({ documentType = 'quotation' }) {
  return (
    <QuotationWorkspace documentType={documentType}>
      {(props) => <NewQuotation key={props.workspace.activeId} {...props} />}
    </QuotationWorkspace>
  );
}

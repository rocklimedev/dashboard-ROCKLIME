import FlatPriceInput from '../Quotation/FlatPriceInput';
import './CartItemRow.styles.css';
// src/components/POS-NEW/CartItemRow.jsx
import React, { useMemo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Row,
  Col,
  Typography,
  Button,
  InputNumber,
  Select,
  Divider,
  Space,
  Tag,
  Popconfirm,
} from 'antd';
import { LazyLoadImage } from 'react-lazy-load-image-component';
import { allocationKey } from '../Quotation/quoteRoomGroups';
import { inr } from '../../utils/quotationMath';
import {
  HolderOutlined,
  PlusOutlined,
  MinusOutlined,
  PictureOutlined,
  DeleteOutlined,
  MoreOutlined,
  DeleteFilled,
  SplitCellsOutlined,
} from '../Common/AppIcons.js';
import styled from 'styled-components';
import { useGetProductByIdQuery } from '../../api/productApi';
import StockBadge from '../Stock/StockBadge';
import RoomAllocation from '../Quotation/RoomAllocation';
import TileCalculator from './TileCalculator';
import { productCompanyCode, productImage } from '../Quotation/productSyncHelpers';

const { Text } = Typography;
const { Option } = Select;

/* ===================== STYLES ===================== */

const ItemContainer = styled.div.attrs(({ isDragging }) => ({
  className: `fv2-cartitemrow-item-container${isDragging ? ' fv2-cartitemrow-item-container--dragging' : ''}`,
}))``;

const MainRow = styled(Row).attrs({ className: 'fv2-cartitemrow-main-row' })``;

const SnoHandle = styled.div.attrs({ className: 'fv2-cartitemrow-sno-handle' })``;

const CartItemImage = styled(LazyLoadImage).attrs({
  className: 'fv2-cartitemrow-cart-item-image',
})``;

const QtyTotalCol = styled(Col).attrs({ className: 'fv2-cartitemrow-qty-total-col' })``;

const RemoveLabel = styled.span.attrs({ className: 'fv2-cartitemrow-remove-label' })``;

const ResponsiveDivider = styled(Divider).attrs({
  className: 'fv2-cartitemrow-responsive-divider',
})``;

const LocationChip = styled(Tag).attrs({ className: 'fv2-cartitemrow-location-chip' })``;

const SplitTags = styled.div.attrs({ className: 'fv2-cartitemrow-split-tags' })``;

const AssignRow = styled.div.attrs({ className: 'fv2-cartitemrow-assign-row' })``;

/* ===================== HELPERS ===================== */

const getPrimaryLocation = (item) => {
  if (Array.isArray(item?.locations) && item.locations.length > 0) {
    return item.locations[0];
  }
  if (item?.floorId) {
    return {
      floorId: item.floorId,
      roomId: item.roomId || null,
      floorName: item.floorName,
      roomName: item.roomName,
      assignedQuantity: item.quantity || 1,
    };
  }
  return null;
};

const getLocations = (item) => {
  if (Array.isArray(item?.locations) && item.locations.length > 0) {
    return item.locations;
  }
  if (item?.floorId) {
    return [
      {
        floorId: item.floorId,
        roomId: item.roomId || null,
        floorName: item.floorName,
        roomName: item.roomName,
        assignedQuantity: item.quantity || 1,
      },
    ];
  }
  return [];
};

/* ===================== COMPONENT ===================== */

const CartItemRow = ({
  item,
  stockInfo,
  itemDiscounts = {},
  itemDiscountTypes = {},
  updatingItems = {},
  handleUpdateQuantity,
  handleRemoveItem,
  handleDiscountChange,
  handleDiscountTypeChange,
  handleMakeOption,
  lineTotal,
  documentType,
  dragEnabled = false,
  serialNumber,
  sectionId,
  quoteAmount,
  editPurchaseLine,
  quoteActions,

  /* Option handling */
  mainCartItems = [],
  handleAssignOptionToParent,

  /* Site layout (quotation) */
  floors = [],
  onLocationChange, // NEW: assigns item to a floor+room together (replaces drag/drop)
  onUpdateAssignedQuantity, // updates allocated qty for current floor/room view
}) => {
  const itemId = item?.productId || item?.id;

  // ── Sortable = reordering via S.No. only (location drag removed) ──
  const {
    attributes: sortableAttributes,
    listeners: sortableListeners,
    setNodeRef: setSortableRef,
    transform,
    transition,
    isDragging: isSorting,
  } = useSortable({
    id: sectionId
      ? sectionId + ':' + allocationKey(item, item._viewIndex)
      : allocationKey(item, item._viewIndex),
    disabled: !dragEnabled,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const isDragging = isSorting;

  const {
    data: product,
    isLoading,
    isFetching,
    isError,
  } = useGetProductByIdQuery(item?.productId, {
    skip: !item?.productId,
  });
  const companyCode = item?.companyCode || productCompanyCode(product);

  const isQuotationMode = (documentType || '').toLowerCase() === 'quotation';
  const quoteImage =
    isQuotationMode &&
    [productImage(item), productImage(product)].find(
      (url) => typeof url === 'string' && url.trim() && !url.includes('via.placeholder.com'),
    );
  const imageUrl = isQuotationMode
    ? quoteImage
    : item?.imageUrl ||
      (Array.isArray(product?.images) ? product.images[0] : null) ||
      'https://via.placeholder.com/80';
  const canUpload = item?.productId && !isLoading && !isFetching && !isError && !quoteImage;

  const isOption =
    Boolean(item?.isOption) ||
    Boolean(item?.isOptionFor) ||
    Boolean(item?.optionType && item?.optionType !== 'main');

  const showDiscountAndTax = ['quotation', 'order'].includes((documentType || '').toLowerCase());

  const currentParentName = item?.parentProductId
    ? mainCartItems.find((m) => m.productId === item.parentProductId)?.name
    : null;

  /* ── Location (Floor / Room) ── */
  const locations = useMemo(() => getLocations(item), [item]);
  const primaryLoc = useMemo(() => getPrimaryLocation(item), [item]);

  const totalQty = Number(item?.quantity) || 0;
  const totalAssigned = locations.reduce((s, l) => s + (Number(l.assignedQuantity) || 0), 0);
  const remainingQty = Math.max(0, totalQty - totalAssigned);
  const isSplit = locations.length > 1;
  const hasPartialUnassigned = remainingQty > 0 && locations.length > 0;

  const viewAssignedQty = item?._viewAssignedQty != null ? Number(item._viewAssignedQty) : null;
  const isPartialUnassignedView = Boolean(item?._partialUnassigned);

  const isLocationView = viewAssignedQty != null;
  const displayQty = isLocationView ? viewAssignedQty : Number(item?.quantity) || 1;

  const locationLabel = useMemo(() => {
    if (!primaryLoc?.floorId) return null;
    const floorName =
      primaryLoc.floorName ||
      floors.find((f) => f.floorId === primaryLoc.floorId)?.floorName ||
      'Floor';
    if (!primaryLoc.roomId) return floorName;
    const floor = floors.find((f) => f.floorId === primaryLoc.floorId);
    const roomName =
      primaryLoc.roomName ||
      floor?.rooms?.find((r) => r.roomId === primaryLoc.roomId)?.roomName ||
      'Room';
    return floor?.implicit || !floor?.floorName ? roomName : `${floorName} › ${roomName}`;
  }, [primaryLoc, floors]);

  const resolveLocLabel = (loc) => {
    const floorName =
      loc.floorName || floors.find((f) => f.floorId === loc.floorId)?.floorName || 'Floor';
    if (!loc.roomId) return floorName;
    const floor = floors.find((f) => f.floorId === loc.floorId);
    const roomName =
      loc.roomName || floor?.rooms?.find((r) => r.roomId === loc.roomId)?.roomName || 'Room';
    if (floor?.implicit || !floor?.floorName) return roomName;
    return `${floorName} › ${roomName}`;
  };

  const canSplit = floors.some((f) => f.floorId && !f.implicit && f.rooms?.some((r) => r.roomId));
  const [allocating, setAllocating] = React.useState(false);
  // Quantity change: edit allocated qty when in a location view, otherwise edit total
  const handleQtyChange = (raw) => {
    const newVal = Math.max(1, Number(raw) || 1);

    if (isQuotationMode && canSplit && newVal > displayQty) setAllocating(true);
    if (isLocationView && typeof onUpdateAssignedQuantity === 'function') {
      onUpdateAssignedQuantity(
        itemId,
        newVal,
        item._viewFloorId ?? null,
        item._viewRoomId ?? null,
        isPartialUnassignedView,
        item._viewIndex,
      );
    } else {
      handleUpdateQuantity?.(item.productId, newVal);
    }
  };

  /* ── Room assignment: one picker, assigns on choice ── */
  // Rooms-only quotations keep their rooms under a hidden floor (implicit).
  const roomOptions = useMemo(() => {
    const rows = floors.filter((f) => (f.rooms || []).length);
    const opt = (f, r) => ({ value: `${f.floorId}|${r.roomId}`, label: r.roomName });
    if (rows.every((f) => f.implicit || !f.floorName))
      return rows.flatMap((f) => f.rooms.map((r) => opt(f, r)));
    return rows.map((f) => ({
      label: f.implicit ? 'Rooms' : f.floorName,
      options: f.rooms.map((r) => opt(f, r)),
    }));
  }, [floors]);
  const hasRooms = floors.some((f) => (f.rooms || []).length);
  const assignedValue =
    primaryLoc?.floorId && primaryLoc?.roomId
      ? `${primaryLoc.floorId}|${primaryLoc.roomId}`
      : undefined;
  const handleRoomPick = (v) => {
    if (!v) return onLocationChange?.(itemId, null, null);
    const [floorId, roomId] = String(v).split('|');
    onLocationChange?.(itemId, floorId, roomId);
  };

  const [failedImage, setFailedImage] = React.useState(null);
  const [expanded, setExpanded] = React.useState(false);
  const purchase = documentType === 'purchase-order';
  if ((isQuotationMode || purchase) && quoteAmount) {
    const name = product?.name || item.name || 'Product';
    const code = companyCode || product?.sku || item.sku || item.barcode;
    const qtyBusy = updatingItems[itemId];
    const partialView = isLocationView && displayQty < totalQty;
    const remove = (e) =>
      partialView
        ? onUpdateAssignedQuantity(
            itemId,
            0,
            item._viewFloorId,
            item._viewRoomId,
            isPartialUnassignedView,
            item._viewIndex,
          )
        : handleRemoveItem?.(e, itemId);
    const moveToRoom = (value) => {
      if (!value) return quoteActions.moveShare(item, null, displayQty);
      const [floorId, roomId] = value.split('|');
      const floor = floors.find((f) => f.floorId === floorId);
      const room = floor?.rooms.find((r) => r.roomId === roomId);
      if (room)
        quoteActions.moveShare(
          item,
          { floorId, roomId, floorName: floor.floorName, roomName: room.roomName },
          displayQty,
        );
    };
    return (
      <div
        className={[
          'quote-line',
          isDragging ? 'is-dragging' : '',
          isOption ? 'is-optional' : '',
        ].join(' ')}
        ref={setSortableRef}
        style={style}
      >
        <div className="quote-card">
          {dragEnabled && (
            <button
              type="button"
              className="quote-grip"
              {...sortableAttributes}
              {...sortableListeners}
              aria-label={'Reorder ' + name}
              title="Drag to reorder"
            >
              <HolderOutlined />
            </button>
          )}
          <button
            className="quote-photo"
            type="button"
            aria-label={'View ' + name}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {imageUrl && failedImage !== imageUrl ? (
              <img src={imageUrl} alt="" loading="lazy" onError={() => setFailedImage(imageUrl)} />
            ) : (
              <PictureOutlined />
            )}
          </button>
          <div className="quote-body">
            <div className="quote-heading">
              <button
                type="button"
                className="quote-product"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                <strong title={name}>{name}</strong>
                <small>
                  {[
                    code,
                    isSplit ? 'Split' : locationLabel,
                    hasPartialUnassigned ? 'Partly assigned' : null,
                    item.flatPrice != null && item.flatPrice !== '' ? 'Flat price' : null,
                  ]
                    .filter(Boolean)
                    .join(' / ')}
                </small>
              </button>
              <div className="quote-price">
                <strong className="quote-net">{inr(quoteAmount(item))}</strong>
                {isOption && (
                  <small>Optional{item.optionType ? ' / ' + item.optionType : ''}</small>
                )}
              </div>
            </div>
            <div className="quote-actions">
              {purchase ? (
                <label className="quote-unit purchase-rate">
                  Rate (₹)
                  <InputNumber
                    min={0}
                    controls={false}
                    value={item.unitPrice}
                    aria-label={'Purchase rate for ' + name}
                    onChange={(v) => editPurchaseLine(itemId, { unitPrice: v ?? 0 })}
                  />
                </label>
              ) : (
                <span className="quote-unit">{inr(item.price)} each</span>
              )}
              <div className="quote-stepper">
                <Button
                  type="text"
                  icon={<MinusOutlined />}
                  aria-label={'Decrease quantity for ' + name}
                  disabled={qtyBusy || displayQty <= 1}
                  onClick={() => handleQtyChange(displayQty - 1)}
                />
                <InputNumber
                  aria-label={'Quantity for ' + name}
                  min={1}
                  value={displayQty}
                  disabled={qtyBusy}
                  onChange={handleQtyChange}
                  controls={false}
                  variant="borderless"
                />
                <Button
                  type="text"
                  icon={<PlusOutlined />}
                  aria-label={'Increase quantity for ' + name}
                  disabled={qtyBusy}
                  onClick={() => handleQtyChange(displayQty + 1)}
                />
              </div>
              <div className="quote-off">
                <span>Discount</span>{' '}
                <Space.Compact className="quote-discount">
                  <InputNumber
                    min={0}
                    aria-label={'Discount for ' + name}
                    controls={false}
                    value={itemDiscounts[itemId] ?? 0}
                    onChange={(v) => handleDiscountChange?.(itemId, v ?? 0)}
                  />
                  <Select
                    aria-label={'Discount unit for ' + name}
                    value={itemDiscountTypes[itemId] || 'percent'}
                    onChange={(v) => handleDiscountTypeChange?.(itemId, v)}
                    options={[
                      { value: 'percent', label: '%' },
                      { value: 'fixed', label: purchase ? '₹/pc' : '₹' },
                    ]}
                  />
                </Space.Compact>
              </div>
              <div className="quote-links">
                {canSplit && (
                  <Button
                    type={allocating ? 'default' : 'text'}
                    icon={<SplitCellsOutlined />}
                    aria-label={'Allocate rooms for ' + name}
                    aria-expanded={allocating}
                    onClick={() => setAllocating(!allocating)}
                  >
                    {totalQty > 1 ? 'Split' : 'Room'}
                  </Button>
                )}
                <Button
                  type="text"
                  icon={<MoreOutlined />}
                  aria-expanded={expanded}
                  aria-label={'Details and actions for ' + name}
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded ? 'Less' : 'Details'}
                </Button>
                <Popconfirm
                  title={
                    partialView
                      ? 'Remove only this allocation from the quotation?'
                      : 'Remove this product from the cart?'
                  }
                  okText="Remove"
                  okButtonProps={{ danger: true }}
                  onConfirm={remove}
                  disabled={qtyBusy}
                >
                  <Button
                    danger
                    type="text"
                    icon={<DeleteOutlined />}
                    disabled={qtyBusy}
                    aria-label={(partialView ? 'Remove allocation for ' : 'Remove ') + name}
                  />
                </Popconfirm>
              </div>
            </div>
          </div>
        </div>
        {canSplit && allocating && (
          <RoomAllocation
            item={item}
            floors={floors}
            disabled={!!qtyBusy}
            onChange={(locations) => quoteActions.setAllocations(itemId, locations)}
            createRoom={quoteActions.createSplitRoom}
            onClose={() => setAllocating(false)}
          />
        )}
        {expanded && (
          <div className="quote-line-details">
            {purchase ? (
              <span>
                MRP {inr(item.mrp)} · Net per unit {inr(quoteAmount(item) / displayQty)}
              </span>
            ) : (
              <div className="quote-line-pricing">
                <label>
                  Flat price / unit
                  <FlatPriceInput productId={itemId}
                    size="small"
                    min={0}
                    placeholder="No override"
                    value={item.flatPrice ?? null}
                    onChange={(value) => quoteActions.editItem(itemId, { flatPrice: value })}
                  />
                </label>
                <label>
                  Extra discount / unit
                  <InputNumber
                    size="small"
                    min={0}
                    value={item.additionalDiscount ?? 0}
                    onChange={(value) =>
                      quoteActions.editItem(itemId, { additionalDiscount: value ?? 0 })
                    }
                  />
                </label>
                {!isOption && (
                  <Button size="small" onClick={() => quoteActions.addOption(item)}>
                    Add option / variant
                  </Button>
                )}
                {canUpload && quoteActions.upload && (
                  <Button size="small" onClick={() => quoteActions.upload(item)}>
                    Upload product image
                  </Button>
                )}
              </div>
            )}
            {stockInfo && (
              <div className="fv2-cartitemrow-1fbc87ccc0">
                <StockBadge
                  available={stockInfo.available}
                  reserved={stockInfo.reserved}
                  incoming={stockInfo.incoming}
                  lowAt={stockInfo.lowAt}
                  nextDate={stockInfo.nextIncoming}
                  need={Number(item?.quantity) || 0}
                />
              </div>
            )}

            {isQuotationMode && viewAssignedQty != null && (
              <div className="fv2-cartitemrow-1fbc87ccc0">
                {isPartialUnassignedView ? (
                  <Tag color="orange">Unassigned portion ×{viewAssignedQty}</Tag>
                ) : (
                  <Tag color="cyan">Here ×{viewAssignedQty}</Tag>
                )}
              </div>
            )}

            {isQuotationMode && !isSplit && locationLabel && (
              <LocationChip color="blue">{locationLabel}</LocationChip>
            )}

            {isQuotationMode && isSplit && (
              <SplitTags>
                {locations.map((l, idx) => (
                  <Tag key={`${l.floorId}-${l.roomId || 'none'}-${idx}`} color="purple">
                    {resolveLocLabel(l)} ×{l.assignedQuantity || 1}
                  </Tag>
                ))}
                {hasPartialUnassigned && <Tag color="orange">Unassigned ×{remainingQty}</Tag>}
              </SplitTags>
            )}

            {isQuotationMode && !isSplit && hasPartialUnassigned && locations.length === 1 && (
              <div className="fv2-cartitemrow-1fbc87ccc0">
                <Tag color="orange">Unassigned ×{remainingQty}</Tag>
              </div>
            )}

            {/* ── Room: pick it and the item is assigned ── */}
            {isLocationView && hasRooms && (
              <Select
                size="small"
                aria-label="Move allocation to room"
                placeholder="Move allocation to room"
                className="quote-move-room"
                options={roomOptions}
                showSearch
                optionFilterProp="label"
                allowClear
                disabled={qtyBusy}
                value={item._viewRoomId ? item._viewFloorId + '|' + item._viewRoomId : undefined}
                onChange={moveToRoom}
              />
            )}
            {canSplit && item._viewRoomId && displayQty >= 2 && (
              <Button
                size="small"
                disabled={qtyBusy}
                onClick={() => quoteActions.moveShare(item, null, 1)}
              >
                Split 1 to unassigned
              </Button>
            )}
            {!isLocationView && onLocationChange && hasRooms && !isSplit && (
              <AssignRow>
                <Select
                  className="fv2-cartitemrow-938dfc111d"
                  size="small"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="Choose room"

                  value={assignedValue}
                  onChange={handleRoomPick}
                  options={roomOptions}
                />
              </AssignRow>
            )}

            {isQuotationMode && handleMakeOption && (
              <Space className="fv2-cartitemrow-16aa65c514" wrap>
                <Select
                  className="fv2-cartitemrow-fb26dcf3b0"
                  size="small"
                  value={item.optionType || 'main'}
                  onChange={(v) =>
                    handleMakeOption(item.productId, v === 'main' ? null : v, item.parentProductId)
                  }
                >
                  <Option value="main">Main Product</Option>
                  <Option value="addon">Add-on</Option>
                  <Option value="upgrade">Upgrade</Option>
                  <Option value="variant">Variant</Option>
                </Select>
              </Space>
            )}

            {isOption && isQuotationMode && mainCartItems.length > 0 && (
              <div className="fv2-cartitemrow-16aa65c514">
                <Text className="fv2-cartitemrow-f30652ca3e" type="secondary">
                  Attach to Main Product:
                </Text>
                <Select
                  className="fv2-cartitemrow-0d7e10774a"
                  size="small"
                  placeholder="Select main product..."
                  value={item.parentProductId || item.isOptionFor || undefined}
                  onChange={(parentId) => handleAssignOptionToParent?.(item.productId, parentId)}

                  allowClear
                >
                  {mainCartItems.map((main) => (
                    <Option key={main.productId} value={main.productId}>
                      {main.name}
                    </Option>
                  ))}
                </Select>

                {currentParentName && (
                  <Tag className="fv2-cartitemrow-d8f7c55c9a" color="blue">
                    Attached to: {currentParentName}
                  </Tag>
                )}
              </div>
            )}

            <TileCalculator product={product} onApply={handleQtyChange} disabled={qtyBusy} />
          </div>
        )}
      </div>
    );
  }
  if (isLoading) return <div className="fv2-cartitemrow-645379e773">Loading...</div>;

  return (
    <ItemContainer ref={setSortableRef} style={style} isDragging={isDragging}>
      <MainRow gutter={[12, 12]} align="middle">
        {/* S.No. — drag this to reorder (priority) */}
        {dragEnabled && (
          <Col flex="0 0 36px">
            <SnoHandle {...sortableAttributes} {...sortableListeners} title="Drag to reorder">
              {serialNumber ?? '–'}
            </SnoHandle>
          </Col>
        )}

        {/* IMAGE */}
        <Col flex="0 0 auto">
          <CartItemImage src={imageUrl} alt={item?.name} />
        </Col>

        {/* CONTENT */}
        <Col className="fv2-cartitemrow-23e4be640d" flex="1 1 160px">
          <Text className="fv2-cartitemrow-b8fd776dfa" strong ellipsis>
            {product?.name || item?.name}
          </Text>

          <div className="fv2-cartitemrow-1fbc87ccc0">
            {companyCode && (
              <Text type="secondary" style={{ marginInlineEnd: 8 }}>
                {companyCode}
              </Text>
            )}
            <Text type="success">₹{Number(item?.price || 0).toLocaleString()}</Text>
            {isOption && (
              <Tag className="fv2-cartitemrow-318bf3c263" color="orange">
                Optional
              </Tag>
            )}
            {isSplit && (
              <Tag className="fv2-cartitemrow-318bf3c263" color="purple">
                Split
              </Tag>
            )}
          </div>
          {stockInfo && (
            <div className="fv2-cartitemrow-1fbc87ccc0">
              <StockBadge
                available={stockInfo.available}
                reserved={stockInfo.reserved}
                incoming={stockInfo.incoming}
                lowAt={stockInfo.lowAt}
                nextDate={stockInfo.nextIncoming}
                need={Number(item?.quantity) || 0}
              />
            </div>
          )}

          {showDiscountAndTax && (
            <Space className="fv2-cartitemrow-16aa65c514" wrap>
              <Select
                className="fv2-cartitemrow-9a71741ce7"
                size="small"
                value={itemDiscountTypes[item?.productId] || 'percent'}
                onChange={(v) => handleDiscountTypeChange?.(item.productId, v)}
              >
                <Option value="percent">%</Option>
                <Option value="fixed">₹</Option>
              </Select>

              <InputNumber
                className="fv2-cartitemrow-f89aeb003c"
                size="small"
                value={itemDiscounts[item?.productId] ?? 0}
                onChange={(v) => handleDiscountChange?.(item.productId, v ?? 0)}
              />
            </Space>
          )}
        </Col>

        {/* QUANTITY & TOTAL */}
        <QtyTotalCol flex="0 0 auto">
          <Space size="small" wrap>
            <Button
              size="small"
              onClick={() => handleQtyChange(displayQty - 1)}
              disabled={updatingItems[item?.productId] || displayQty <= 1}
            >
              -
            </Button>

            <InputNumber
              className="fv2-cartitemrow-9cb1382127"
              min={1}
              size="small"
              value={displayQty}
              onChange={handleQtyChange}

              disabled={updatingItems[item?.productId]}
            />

            <Button
              size="small"
              onClick={() => handleQtyChange(displayQty + 1)}
              disabled={updatingItems[item?.productId]}
            >
              +
            </Button>
            <TileCalculator
              product={product}
              onApply={handleQtyChange}
              disabled={updatingItems[item?.productId]}
            />
          </Space>

          <div className="fv2-cartitemrow-784a37453a">
            <Text className="fv2-cartitemrow-9ef4911efa" strong>
              ₹{lineTotal?.(item) || '0.00'}
            </Text>
          </div>

          <Button
            danger
            size="small"
            icon={<DeleteFilled />}
            onClick={(e) => handleRemoveItem?.(e, item.productId)}
          >
            <RemoveLabel>Remove</RemoveLabel>
          </Button>
        </QtyTotalCol>
      </MainRow>

      <ResponsiveDivider />
    </ItemContainer>
  );
};

export default CartItemRow;

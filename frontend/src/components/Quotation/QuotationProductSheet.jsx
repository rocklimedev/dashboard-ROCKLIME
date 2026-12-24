import FlatPriceInput from './FlatPriceInput';
import { duplicateQuotationLocation } from './duplicateQuotationLocation';
import Loader from '../Common/Loader';
import QuotationProductImageModal from './QuotationProductImageModal';
import useCan from '../../utils/useCan';
import { useSearchProductsQuery } from '../../api/productApi';
import './QuotationProductSheet.styles.css';
import { lineAmounts } from '../../utils/quotationMath';
// src/components/Quotation/QuotationProductSheet.jsx
//
// Fully self-contained multi-location quantity split support.
// No AssignItemModal required.
//
// Rules:
//   - One product has a fixed total `qty` = sum of all locations[].assignedQuantity
//   - You can freely move any share between floors/rooms
//   - "Split" button (when qty ≥ 2) creates a new share of 1 in Unassigned
//   - Editing qty on a share only affects that location's assignedQuantity
//   - Drag the S.No. handle to reorder rows within a section (like the Cart)
//   - A share is only ever "Unassigned" or "Floor + Room" — never a bare
//     floor. There is exactly ONE Unassigned tab, at the top level.
//   - Floor and room tabs each have rename (✏️) and delete (🗑) icons.
//     Deleting moves that tab's items back to Unassigned (handled by the
//     parent via onDeleteFloor / onDeleteRoom).

import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Tabs,
  Input,
  InputNumber,
  Select,
  Button,
  Typography,
  Space,
  Tooltip,
  Alert,
  Image,
  Popover,
} from 'antd';
import { toast } from 'sonner';
import {
  DeleteOutlined,
  EditOutlined,
  CopyOutlined,
  PlusOutlined,
  SearchOutlined,
  ScissorOutlined,
  UploadOutlined,
  CloseOutlined,
} from '../Common/AppIcons.js';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import './quotationproductsheet.css';
import { productImage, productCompanyCode } from './productSyncHelpers';
import { v4 as uuidv4 } from 'uuid';
import { shareKey, nextSectionPriority, reorderShares, addCatalogShare } from './shareHelpers';

const { Option } = Select;
const { Text } = Typography;

const UNASSIGNED = '__unassigned__';
const UNASSIGNED_TARGET = { floorId: null, roomId: null, floorName: null, roomName: null };

// A section only ever exists for the single global Unassigned bucket, or
// for a concrete floor+room pair. A floor without a room is not a valid
// section, so it collapses to Unassigned.
const sectionKey = (floorId, roomId) => (floorId && roomId ? `${floorId}::${roomId}` : UNASSIGNED);

const locationKey = shareKey;

// Stable row id used both as React key and as the dnd-kit sortable id.
const rowId = (p) => `${p.productId}::${p._locationKey || 'root'}`;
// Company code lives in product.meta under this key.
// Copy into quotation items so the code is shown immediately and survives saving.
const codeOf = productCompanyCode;
const lineTotal = (p, qtyOverride) => {
  const qty = qtyOverride !== undefined ? Number(qtyOverride) : Number(p.qty) || 0;
  const price = Number(p.sellingPrice) || 0;
  return lineAmounts({ ...p, price, quantity: qty }).net;
};

/* ───────────────────────── Tab label with rename / delete ───────────────────────── */
function TabLabel({ text, onEdit, onDelete, onDuplicate }) {
  // Only the icons swallow the click, so the label text still
  // bubbles up to the Tabs and switches the tab.
  const handle = (fn) => (e) => {
    e.stopPropagation();
    fn?.();
  };

  return (
    <span className="fv2-quotationproductsheet-0efdaa01bf">
      {text}
      <Tooltip title="Rename">
        <EditOutlined className="fv2-quotationproductsheet-2e0996d2d9" onClick={handle(onEdit)} />
      </Tooltip>
      <Tooltip title="Duplicate">
        <CopyOutlined
          aria-label="Duplicate"
          className="fv2-quotationproductsheet-2e0996d2d9"
          onClick={handle(onDuplicate)}
        />
      </Tooltip>
      <Tooltip title="Delete">
        <DeleteOutlined
          className="fv2-quotationproductsheet-cc5cfcaf91"

          onClick={handle(onDelete)}
        />
      </Tooltip>
    </span>
  );
}

/* ───────────────────────── Catalog row ───────────────────────── */
function CatalogItem({ product, price, onAdd, alreadyAdded }) {
  const code = codeOf(product);
  return (
    <div className="qs-catalog-item">
      <span className="qs-catalog-name">
        {product.name}
        {code && (
          <Text className="fv2-quotationproductsheet-2cb7ca63f8" type="secondary">
            {code}
          </Text>
        )}
      </span>
      <span className="qs-catalog-price">₹{price.toFixed(2)}</span>
      <Button
        type="text"
        size="small"
        icon={<PlusOutlined />}
        title={
          alreadyAdded
            ? "Add one more quantity to the section you're viewing"
            : "Add to the section you're viewing"
        }
        onClick={() => onAdd(product)}
      />
    </div>
  );
}

/* ───────────────────────── S.No. drag handle (reorder) ───────────────────────── */
const SNO_HANDLE_STYLE = {
  cursor: 'grab',
  minWidth: 28,
  height: 28,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 12,
  fontWeight: 600,
  color: '#595959',
  borderRadius: 6,
  userSelect: 'none',
  background: '#f5f5f5',
};

/* ───────────────────────── Product row ───────────────────────── */
function ProductRow({
  product,
  serialNumber,
  floors,
  onChangeSectionQty,
  onMoveShare,
  onSplitShare,
  onRemove,
  onAddOption,
  onUploadImage,
  dragEnabled = true,
}) {
  const sectionQty = product._sectionQty ?? product.qty;
  const hasMultipleLocations = Array.isArray(product.locations) && product.locations.length > 1;
  const hasFlatPrice = product.flatPrice != null && product.flatPrice !== '';
  const [flatPriceOpen, setFlatPriceOpen] = useState(false);
  const [additionalDiscountOpen, setAdditionalDiscountOpen] = useState(false);
  const [failedImageUrl, setFailedImageUrl] = useState(null);
  const imageUrl = String(productImage(product)).trim();

  /**
   * Floor selection is staged locally and does NOT move the item by
   * itself — a floor with no room is not a valid assignment. The move
   * only commits (via onMoveShare) once a room is also chosen.
   */
  const [pendingFloorId, setPendingFloorId] = useState(product.floorId || undefined);

  useEffect(() => {
    setPendingFloorId(product.floorId || undefined);
  }, [product.floorId, product.roomId]);

  const pendingFloor = floors.find((f) => f.floorId === pendingFloorId);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: rowId(product),
    disabled: !dragEnabled,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.75 : 1,
    background: isDragging ? '#fafafa' : undefined,
    boxShadow: isDragging ? '0 10px 25px rgba(0,0,0,0.15)' : undefined,
    position: 'relative',
    zIndex: isDragging ? 100 : 'auto',
  };

  const handleFloorChange = (floorId) => {
    if (!floorId) {
      setPendingFloorId(undefined);
      onMoveShare(product.productId, product._locationKey, {
        floorId: null,
        roomId: null,
      });
      return;
    }
    setPendingFloorId(floorId);
  };

  const handleRoomChange = (roomId) => {
    if (!roomId || !pendingFloorId) {
      onMoveShare(product.productId, product._locationKey, {
        floorId: null,
        roomId: null,
      });
      return;
    }
    onMoveShare(product.productId, product._locationKey, {
      floorId: pendingFloorId,
      roomId,
    });
  };

  const isFullyAssigned = Boolean(product.floorId && product.roomId);

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={`qs-row${product.isOptionFor ? ' qs-option-row' : ''}`}
    >
      {dragEnabled && (
        <td className="qs-cell qs-sno-cell fv2-quotationproductsheet-df00efa5d6">
          <div {...attributes} {...listeners} style={SNO_HANDLE_STYLE} title="Drag to reorder">
            {serialNumber ?? '–'}
          </div>
        </td>
      )}

      <td className="qs-cell">
        {imageUrl && failedImageUrl !== imageUrl ? (
          <Image
            className="fv2-quotationproductsheet-614b82d889"
            src={imageUrl}
            alt={product.name}
            width={48}
            height={48}
            onError={() => setFailedImageUrl(imageUrl)}
          />
        ) : onUploadImage && product.productId ? (
          <Tooltip title="Upload product image">
            <Button
              size="small"
              icon={<UploadOutlined />}
              aria-label={`Upload image for ${product.name}`}
              onClick={() => onUploadImage(product)}
            />
          </Tooltip>
        ) : (
          <Text type="secondary">—</Text>
        )}
      </td>
      <td className="qs-cell qs-name-cell">
        {product.isOptionFor && <span className="qs-option-arrow">↳ </span>}
        {product.name}
        {hasMultipleLocations && (
          <Text className="fv2-quotationproductsheet-8e51cc71e3" type="secondary">
            (split)
          </Text>
        )}
      </td>
      <td className="qs-cell qs-readonly">{codeOf(product) || '–'}</td>
      <td className="qs-cell">
        <InputNumber
          size="small"
          min={1}
          value={sectionQty}
          onChange={(v) => onChangeSectionQty(product.productId, product._locationKey, v)}
          className="qs-cell-input"
        />
      </td>

      <td className="qs-cell qs-price-cell">
        <Space size={4}>
          <Text
            className="qs-readonly"
            delete={hasFlatPrice}
            type={hasFlatPrice ? 'secondary' : undefined}
          >
            ₹{Number(product.sellingPrice || 0).toFixed(2)}
          </Text>
          <Popover
            trigger="click"
            placement="topRight"
            title="Flat price / unit ₹"
            open={flatPriceOpen}
            onOpenChange={setFlatPriceOpen}
            destroyOnHidden
            content={
              <FlatPriceInput productId={product.productId}
                autoFocus
                size="small"
                min={0}
                precision={2}
                value={product.flatPrice}
                placeholder="Optional"
                aria-label="Flat price / unit ₹"
                onChange={(value) =>
                  onChangeSectionQty(product.productId, null, null, { flatPrice: value })
                }
                onPressEnter={() => setFlatPriceOpen(false)}
              />
            }
          >
            <Button
              size="small"
              aria-label="Edit flat price per unit"
              aria-expanded={flatPriceOpen}
            >
              F
            </Button>
          </Popover>
        </Space>
        {hasFlatPrice && (
          <div>
            <Text strong>₹{Number(product.flatPrice).toFixed(2)}</Text>
          </div>
        )}
      </td>

      <td className="qs-cell">
        <Space.Compact>
          <InputNumber
            className="fv2-quotationproductsheet-a66291620a"
            size="small"
            min={0}
            value={product.discount}
            onChange={(v) =>
              onChangeSectionQty(product.productId, null, null, {
                discount: v,
              })
            }
          />
          <Select
            className="fv2-quotationproductsheet-2ed18c2afc"
            size="small"
            value={product.discountType}
            onChange={(v) =>
              onChangeSectionQty(product.productId, null, null, {
                discountType: v,
              })
            }
          >
            <Option value="fixed">₹</Option>
            <Option value="percent">%</Option>
          </Select>
          <Popover
            trigger="click"
            placement="topRight"
            title="Additional discount / unit ₹"
            open={additionalDiscountOpen}
            onOpenChange={setAdditionalDiscountOpen}
            destroyOnHidden
            content={
              <InputNumber
                autoFocus
                size="small"
                min={0}
                precision={2}
                value={product.additionalDiscount}
                placeholder="0"
                aria-label="Additional discount / unit ₹"
                onChange={(value) =>
                  onChangeSectionQty(product.productId, null, null, { additionalDiscount: value })
                }
                onPressEnter={() => setAdditionalDiscountOpen(false)}
              />
            }
          >
            <Button
              size="small"
              icon={<PlusOutlined />}
              aria-label="Edit additional discount per unit"
              aria-expanded={additionalDiscountOpen}
            />
          </Popover>
        </Space.Compact>
        {Number(product.additionalDiscount) > 0 && (
          <div>
            <Text type="secondary">+ ₹{Number(product.additionalDiscount).toFixed(2)} / unit</Text>
          </div>
        )}
      </td>

      <td className="qs-cell qs-location-cell">
        <Space.Compact className="qs-location-selects">
          <Select
            className="fv2-quotationproductsheet-fa9259d0b4"
            size="small"
            placeholder="Floor"
            value={pendingFloorId}

            allowClear
            onChange={handleFloorChange}
          >
            {floors.map((f) => (
              <Option key={f.floorId} value={f.floorId}>
                {f.floorName}
              </Option>
            ))}
          </Select>
          <Select
            className="fv2-quotationproductsheet-fa9259d0b4"
            size="small"
            placeholder="Room"
            value={product.roomId || undefined}

            allowClear
            disabled={!pendingFloorId}
            onChange={handleRoomChange}
          >
            {(pendingFloor?.rooms || []).map((r) => (
              <Option key={r.roomId} value={r.roomId}>
                {r.roomName}
              </Option>
            ))}
          </Select>
        </Space.Compact>

        {!isFullyAssigned && (
          <Text className="fv2-quotationproductsheet-a1ff7e3d33" type="secondary">
            Pick both a floor and a room to assign
          </Text>
        )}
      </td>

      <td className="qs-cell qs-readonly qs-total-cell">
        ₹{lineTotal(product, sectionQty).toFixed(2)}
      </td>

      <td className="qs-cell qs-actions">
        {!product.isOptionFor && (
          <Tooltip title="Add option / variant">
            <Button
              type="text"
              size="small"
              icon={<PlusOutlined />}
              onClick={() => onAddOption(product)}
            />
          </Tooltip>
        )}

        {sectionQty >= 2 && (
          <Tooltip title="Split 1 qty into a new Unassigned share">
            <Button
              type="text"
              size="small"
              icon={<ScissorOutlined />}
              onClick={() => onSplitShare(product.productId, product._locationKey)}
            />
          </Tooltip>
        )}

        <Button
          danger
          type="text"
          size="small"
          icon={<DeleteOutlined />}
          onClick={() =>
            onRemove(product.productId, {
              _locationKey: product._locationKey,
              floorId: product.floorId || null,
              roomId: product.roomId || null,
              areaId: product.areaId || null,
            })
          }
        />
      </td>
    </tr>
  );
}

function ProductSearchRow({ onSelect, onCancel }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const term = search.trim();

  useEffect(() => {
    const timeout = setTimeout(() => setQuery(term), 400);
    return () => clearTimeout(timeout);
  }, [term]);

  const {
    currentData = [],
    isFetching,
    isError,
  } = useSearchProductsQuery(query, {
    skip: query.length < 2,
  });
  const searching = term.length >= 2 && (term !== query || isFetching);
  const options =
    term.length >= 2 && term === query && !isFetching && !isError
      ? currentData.map((product) => {
          const code = codeOf(product) || product.product_code;
          return {
            value: product.id || product.productId,
            label: code ? `${code} · ${product.name}` : product.name,
            product,
          };
        })
      : [];

  let searchMessage = 'Type at least 2 characters';
  if (searching) searchMessage = 'Searching products…';
  else if (term.length >= 2)
    searchMessage = isError ? 'Product search failed' : 'No products found';

  return (
    <tr className="qs-row">
      <td className="qs-cell" colSpan={9}>
        <Select
          autoFocus
          showSearch
          filterOption={false}
          size="small"
          className="qs-product-code-search"
          placeholder="Search by product code or name"
          aria-label="Search by product code or name"
          searchValue={search}
          onSearch={setSearch}
          options={options}
          loading={searching}
          notFoundContent={searchMessage}
          onSelect={(_, option) => onSelect(option.product)}
        />
      </td>
      <td className="qs-cell qs-actions">
        <Button
          size="small"
          type="text"
          icon={<CloseOutlined />}
          aria-label="Cancel adding product"
          onClick={onCancel}
        />
      </td>
    </tr>
  );
}

/* ───────────────────────── Sheet section ───────────────────────── */
function SheetSection({
  title,
  subtitle,
  products,
  floors,
  onChangeSectionQty,
  onMoveShare,
  onSplitShare,
  onRemove,
  onAddOption,
  onUploadImage,
  onReorder,
  onAddProduct,
}) {
  const [addingProduct, setAddingProduct] = useState(false);
  const subtotal = products.reduce((sum, p) => sum + lineTotal(p, p._sectionQty ?? p.qty), 0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const ids = useMemo(() => products.map((p) => rowId(p)), [products]);

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = ids.indexOf(active.id);
    const newIndex = ids.indexOf(over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(products, oldIndex, newIndex);
    onReorder?.(reordered);
  };

  return (
    <div className="qs-section">
      <div className="qs-section-header">
        <Text strong>{title}</Text>
        {subtitle && (
          <Text type="secondary" className="qs-section-subtitle">
            {subtitle}
          </Text>
        )}
        <Text type="secondary" className="qs-section-summary">
          {products.length} item{products.length !== 1 ? 's' : ''} · ₹{subtotal.toFixed(2)}
        </Text>
      </div>

      {products.length === 0 && !addingProduct ? (
        <div className="qs-section-empty">No products here yet.</div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <table className="qs-table">
              <thead>
                <tr>
                  <th className="fv2-quotationproductsheet-df00efa5d6">S.No.</th>
                  <th className="fv2-quotationproductsheet-e63f5dbcff">Image</th>
                  <th>Product</th>
                  <th className="fv2-quotationproductsheet-3b450b0d5e">Code</th>
                  <th className="fv2-quotationproductsheet-66fa7bcae1">Qty</th>
                  <th className="fv2-quotationproductsheet-17b19330ea">Price</th>
                  <th className="fv2-quotationproductsheet-92f3162422">Discount</th>
                  <th className="fv2-quotationproductsheet-290858a7fd">Location</th>
                  <th className="fv2-quotationproductsheet-fa9259d0b4">Total</th>
                  <th className="fv2-quotationproductsheet-17b19330ea" />
                </tr>
              </thead>
              <tbody>
                {products.map((p, idx) => (
                  <ProductRow
                    key={rowId(p)}
                    product={p}
                    serialNumber={idx + 1}
                    floors={floors}
                    onChangeSectionQty={onChangeSectionQty}
                    onMoveShare={onMoveShare}
                    onSplitShare={onSplitShare}
                    onRemove={onRemove}
                    onAddOption={onAddOption}
                    onUploadImage={onUploadImage}
                  />
                ))}
                {addingProduct && (
                  <ProductSearchRow
                    onSelect={(product) => {
                      onAddProduct(product);
                      setAddingProduct(false);
                    }}
                    onCancel={() => setAddingProduct(false)}
                  />
                )}
              </tbody>
            </table>
          </SortableContext>
        </DndContext>
      )}
      <div className="qs-section-footer">
        <Button
          size="small"
          icon={<PlusOutlined />}
          disabled={addingProduct}
          onClick={() => setAddingProduct(true)}
        >
          Add product record
        </Button>
      </div>
    </div>
  );
}

/* ───────────────────────── Main component ───────────────────────── */
export default function QuotationProductSheet({
  formData,
  setFormData,
  searchResult,
  isSearching,
  searchTerm,
  onSearch,
  renderCatalog = (catalog) => catalog,
  safeNum,
  onAddOption,
  onAddFloor,
  onEditFloor,
  onDeleteFloor,
  onAddRoom,
  onEditRoom,
  onDeleteRoom,
}) {
  const [activeTab, setActiveTab] = useState(UNASSIGNED);
  const [imageUploadProduct, setImageUploadProduct] = useState(null);
  const can = useCan();
  const onUploadImage = can('products', 'edit') ? setImageUploadProduct : undefined;
  const [activeRoomTab, setActiveRoomTab] = useState({});

  // If the active floor tab was deleted (or was never valid), fall back to
  // Unassigned. Derived rather than stored, so cancelling a delete
  // confirmation never jumps the user off their current tab.
  const safeActiveTab =
    activeTab === UNASSIGNED || formData.floors.some((f) => f.floorId === activeTab)
      ? activeTab
      : UNASSIGNED;

  // Same idea for each floor's room tab: stale/missing key → first room.
  const currentRoomKeyFor = (floor) => {
    const rooms = floor.rooms || [];
    if (!rooms.length) return null;
    const stored = activeRoomTab[floor.floorId];
    return rooms.some((r) => r.roomId === stored) ? stored : rooms[0].roomId;
  };

  const priceOf = (p) => safeNum(p.meta?.['9ba862ef-f993-4873-95ef-1fef10036aa5'], 0);

  // ─── Group by exploding locations[] ──────────────────────────────
  // Anything that isn't a concrete floor+room pair (including legacy
  // floor-only records) falls into the single global Unassigned bucket.
  const productsBySection = useMemo(() => {
    const map = {};

    formData.products.forEach((p) => {
      const locs =
        Array.isArray(p.locations) && p.locations.length > 0
          ? p.locations
          : [
              {
                floorId: p.floorId || null,
                roomId: p.roomId || null,
                assignedQuantity: Number(p.qty) || 0,
                floorName: p.floorName || null,
                roomName: p.roomName || null,
                priority: p.priority ?? 0,
              },
            ];

      locs.forEach((loc) => {
        const key = sectionKey(loc.floorId, loc.roomId);
        const isValidAssignment = Boolean(loc.floorId && loc.roomId);

        (map[key] = map[key] || []).push({
          ...p,
          floorId: isValidAssignment ? loc.floorId : null,
          roomId: isValidAssignment ? loc.roomId : null,
          floorName: isValidAssignment ? loc.floorName : null,
          roomName: isValidAssignment ? loc.roomName : null,
          _sectionQty: Number(loc.assignedQuantity) || 0,
          _locationKey: locationKey(loc),
          // prefer location priority
          _sectionPriority: loc.priority ?? p.priority ?? 0,
        });
      });
    });

    // Sort each section independently using the per-location priority
    Object.values(map).forEach((arr) =>
      arr.sort((a, b) => (a._sectionPriority ?? 0) - (b._sectionPriority ?? 0)),
    );

    return map;
  }, [formData.products]);

  // ─── Helpers ─────────────────────────────────────────────────────
  const buildSingleLocation = (floorId, roomId, floorName, roomName, qty, priority = 0) =>
    floorId && roomId
      ? [
          {
            floorId,
            floorName,
            roomId,
            roomName,
            areaId: null,
            areaName: null,
            assignedQuantity: qty,
            priority,
          },
        ]
      : [];

  const syncSingularFields = (product) => {
    const locs = product.locations || [];
    if (locs.length === 1 && locs[0].floorId && locs[0].roomId) {
      return {
        ...product,
        floorId: locs[0].floorId,
        roomId: locs[0].roomId,
        floorName: locs[0].floorName || null,
        roomName: locs[0].roomName || null,
      };
    }
    return {
      ...product,
      floorId: null,
      roomId: null,
      floorName: null,
      roomName: null,
    };
  };

  // ─── Change qty of one share ─────────────────────────────────────
  // ✅ OPTIMIZED: useCallback prevents re-renders of child components
  const updateSectionQty = useCallback((productId, locKey, newQty, extraFields = null) => {
    setFormData((prev) => {
      const productIndex = prev.products.findIndex((p) => p.productId === productId);
      if (productIndex === -1) return prev;

      const p = prev.products[productIndex];

      if (extraFields) {
        const updated = [...prev.products];
        updated[productIndex] = { ...p, ...extraFields };
        return { ...prev, products: updated };
      }

      let locs = Array.isArray(p.locations) ? [...p.locations] : [];

      if (locs.length === 0) {
        locs = [
          {
            floorId: p.floorId || null,
            roomId: p.roomId || null,
            floorName: p.floorName || null,
            roomName: p.roomName || null,
            areaId: null,
            areaName: null,
            assignedQuantity: Number(p.qty) || 0,
            priority: p.priority ?? 0,
          },
        ];
      }

      const idx = locs.findIndex((l) => locationKey(l) === locKey);
      if (idx === -1) return prev;

      const safeQty = Math.max(1, Number(newQty) || 1);
      locs[idx] = { ...locs[idx], assignedQuantity: safeQty };

      const total = locs.reduce((s, l) => s + (Number(l.assignedQuantity) || 0), 0);

      const updated = [...prev.products];
      updated[productIndex] = syncSingularFields({
        ...p,
        locations: locs,
        qty: total,
      });

      return { ...prev, products: updated };
    });
  }, []);

  // ─── Move one share to another floor/room ────────────────────────
  // A share is only ever "Unassigned" (null/null) or "Floor + Room"
  // (both set) — never a bare floor. Any call missing one half is
  // treated as a full clear back to Unassigned.
  // ✅ OPTIMIZED: useCallback prevents re-renders of child components
  const moveShare = useCallback((productId, locKey, { floorId, roomId }) => {
    const isValidTarget = Boolean(floorId && roomId);
    const targetFloorId = isValidTarget ? floorId : null;
    const targetRoomId = isValidTarget ? roomId : null;

    setFormData((prev) => {
      const floor = prev.floors.find((f) => f.floorId === targetFloorId);
      const room = floor?.rooms?.find((r) => r.roomId === targetRoomId);
      const floorName = floor?.floorName || null;
      const roomName = room?.roomName || null;
      const productIndex = prev.products.findIndex((p) => p.productId === productId);
      if (productIndex === -1) return prev;

      const p = prev.products[productIndex];
      let locs = Array.isArray(p.locations) ? [...p.locations] : [];

      if (locs.length === 0) {
        locs = [
          {
            floorId: p.floorId || null,
            roomId: p.roomId || null,
            floorName: p.floorName || null,
            roomName: p.roomName || null,
            areaId: null,
            areaName: null,
            assignedQuantity: Number(p.qty) || 0,
            priority: p.priority ?? 0,
          },
        ];
      }

      const idx = locs.findIndex((l) => locationKey(l) === locKey);
      if (idx === -1) return prev;

      locs[idx] = {
        ...locs[idx],
        floorId: targetFloorId,
        floorName: targetFloorId ? floorName : null,
        roomId: targetRoomId,
        roomName: targetRoomId ? roomName : null,
        priority: nextSectionPriority(prev.products, targetFloorId, targetRoomId),
      };

      // Merge if target already exists
      const targetKey = sectionKey(locs[idx].floorId, locs[idx].roomId);
      const otherIdx = locs.findIndex(
        (l, i) => i !== idx && sectionKey(l.floorId, l.roomId) === targetKey,
      );
      if (otherIdx !== -1) {
        locs[otherIdx] = {
          ...locs[otherIdx],
          assignedQuantity:
            (Number(locs[otherIdx].assignedQuantity) || 0) +
            (Number(locs[idx].assignedQuantity) || 0),
        };
        locs.splice(idx, 1);
      }

      const total = locs.reduce((s, l) => s + (Number(l.assignedQuantity) || 0), 0);

      const updated = [...prev.products];
      updated[productIndex] = syncSingularFields({
        ...p,
        locations: locs,
        qty: total,
      });

      return { ...prev, products: updated };
    });
  }, []);

  // ─── Split 1 qty from current share into a new Unassigned share ──
  // ✅ OPTIMIZED: useCallback prevents re-renders of child components
  const splitShare = useCallback((productId, locKey) => {
    setFormData((prev) => {
      const productIndex = prev.products.findIndex((p) => p.productId === productId);
      if (productIndex === -1) return prev;

      const p = prev.products[productIndex];
      let locs = Array.isArray(p.locations) ? [...p.locations] : [];

      if (locs.length === 0) {
        locs = [
          {
            floorId: p.floorId || null,
            roomId: p.roomId || null,
            floorName: p.floorName || null,
            roomName: p.roomName || null,
            areaId: null,
            areaName: null,
            assignedQuantity: Number(p.qty) || 0,
            priority: p.priority ?? 0,
          },
        ];
      }

      const idx = locs.findIndex((l) => locationKey(l) === locKey);
      if (idx === -1) return prev;

      const currentQty = Number(locs[idx].assignedQuantity) || 0;
      if (currentQty < 2) {
        toast.warning('Need at least 2 quantity to split');
        return prev;
      }

      locs[idx] = {
        ...locs[idx],
        assignedQuantity: currentQty - 1,
      };

      // Find max priority and add 1 so new split goes to the end
      const priority = nextSectionPriority(prev.products, null, null);

      locs.push({
        shareId: uuidv4(),
        floorId: null,
        floorName: null,
        roomId: null,
        roomName: null,
        areaId: null,
        areaName: null,
        assignedQuantity: 1,
        priority,
      });

      const total = locs.reduce((s, l) => s + (Number(l.assignedQuantity) || 0), 0);

      const updated = [...prev.products];
      updated[productIndex] = syncSingularFields({
        ...p,
        locations: locs,
        qty: total,
      });

      toast.success('Split 1 qty → Unassigned. Assign it to a floor + room.');
      return { ...prev, products: updated };
    });
  }, []);

  // ── Remove Product (location-aware) ──────────────────────────────
  // If the product isn't split across multiple rooms, this behaves like a
  // normal delete. If it IS split, deleting from one room only removes
  // that room's share — other rooms' quantities are left untouched.
  const removeProductFromLocation = (productId, location) => {
    setFormData((prev) => ({
      ...prev,
      products: prev.products.reduce((acc, p) => {
        if (p.productId !== productId) {
          acc.push(p);
          return acc;
        }

        if (!Array.isArray(p.locations) || p.locations.length <= 1 || !location) {
          return acc; // drop it
        }

        const remainingLocations = p.locations.filter(
          (loc) => locationKey(loc) !== location._locationKey,
        );

        if (remainingLocations.length === p.locations.length) {
          acc.push(p);
          return acc;
        }

        if (remainingLocations.length === 0) {
          return acc;
        }

        const newQty = remainingLocations.reduce(
          (sum, loc) => sum + safeNum(loc.assignedQuantity, 0),
          0,
        );
        const primary = remainingLocations[0];

        acc.push({
          ...p,
          qty: newQty,
          locations: remainingLocations,
          floorId: primary.floorId || null,
          floorName: primary.floorName || null,
          roomId: primary.roomId || null,
          roomName: primary.roomName || null,
          areaId: primary.areaId || null,
          areaName: primary.areaName || null,
        });
        return acc;
      }, []),
    }));
  };

  /**
   * Reorder handler passed to each SheetSection.
   * `reorderedSectionProducts` is the section's exploded rows in their
   * new visual order. We map that order back onto `priority` for just
   * those productIds — mirrors handleCartOrderChange in Cart.jsx.
   *
   * FIXED: When a product is split across multiple locations, we track
   * priority PER LOCATION KEY, not just per productId.
   *
   * ✅ OPTIMIZED: useCallback prevents re-renders of child components
   */
  const reorderSection = useCallback((reorderedSectionProducts) => {
    setFormData((prev) => ({
      ...prev,
      products: reorderShares(prev.products, reorderedSectionProducts),
    }));
  }, []);
  // ─── Catalog add ─────────────────────────────────────────────────
  // Adding from the catalog while viewing a floor tab only targets a
  // real floor+room pair. If the floor has no rooms (or none is
  // selected), the new item goes to the global Unassigned tab instead
  // of landing on a bare floor.
  const getCurrentTarget = () => {
    if (safeActiveTab === UNASSIGNED) return UNASSIGNED_TARGET;

    const floor = formData.floors.find((f) => f.floorId === safeActiveTab);
    if (!floor || !floor.rooms?.length) return UNASSIGNED_TARGET;

    const roomId = currentRoomKeyFor(floor);
    const room = floor.rooms.find((r) => r.roomId === roomId);
    if (!room) return UNASSIGNED_TARGET;

    return {
      floorId: floor.floorId,
      roomId: room.roomId,
      floorName: floor.floorName,
      roomName: room.roomName,
    };
  };

  const addFromCatalog = (product, target = getCurrentTarget()) => {
    const productId = product.id || product.productId;

    const price = priceOf(product);

    const newProduct = {
      productId,
      name: product.name || 'Unknown',
      companyCode: productCompanyCode(product),
      imageUrl: productImage(product),
      qty: 1,
      sellingPrice: price,
      discount: 0,
      discountType: 'fixed',
      priority: formData.products.length,
      isOptionFor: null,
      groupId: `grp-${String(productId).slice(0, 8)}`,
      floorId: target.floorId,
      floorName: target.floorName,
      roomId: target.roomId,
      roomName: target.roomName,
      areaId: null,
      areaName: null,
      locations: buildSingleLocation(
        target.floorId,
        target.roomId,
        target.floorName,
        target.roomName,
        1,
        formData.products.length,
      ),
    };

    setFormData((prev) => ({
      ...prev,
      products: addCatalogShare(prev.products, newProduct, target, uuidv4()),
    }));
  };

  const addedProductIds = useMemo(
    () => new Set(formData.products.map((p) => p.productId)),
    [formData.products],
  );

  const duplicateLocation = (floorId, roomId = null) => {
    setFormData((previous) => {
      const result = duplicateQuotationLocation(
        previous.floors,
        previous.products,
        floorId,
        roomId,
        uuidv4,
      );
      return { ...previous, floors: result.floors, products: result.products };
    });
    toast.success(
      roomId ? 'Room duplicated with its products' : 'Floor duplicated with its rooms and products',
    );
  };

  // ─── Tabs ────────────────────────────────────────────────────────
  // Only ONE Unassigned tab exists, at the top level. Each floor tab
  // shows just its rooms. Floor and room tabs carry rename/delete icons.
  const tabItems = [
    {
      key: UNASSIGNED,
      closable: false,
      label: `Unassigned${
        productsBySection[UNASSIGNED]?.length ? ` (${productsBySection[UNASSIGNED].length})` : ''
      }`,
      children: (
        <SheetSection
          title="Unassigned"
          subtitle="Not placed on any floor/room yet"
          products={productsBySection[UNASSIGNED] || []}
          floors={formData.floors}
          onChangeSectionQty={updateSectionQty}
          onMoveShare={moveShare}
          onSplitShare={splitShare}
          onRemove={removeProductFromLocation}
          onAddOption={onAddOption}
          onUploadImage={onUploadImage}
          onReorder={reorderSection}
          onAddProduct={(product) => addFromCatalog(product, UNASSIGNED_TARGET)}
        />
      ),
    },
    ...formData.floors.map((floor) => {
      const rooms = floor.rooms || [];
      const total = rooms.reduce(
        (sum, r) => sum + (productsBySection[sectionKey(floor.floorId, r.roomId)]?.length || 0),
        0,
      );

      // Floor with no rooms yet
      if (!rooms.length) {
        return {
          key: floor.floorId,
          closable: false,
          label: (
            <TabLabel
              text={`🏢 ${floor.floorName}`}
              onEdit={() => onEditFloor?.(floor)}
              onDuplicate={() => duplicateLocation(floor.floorId)}
              onDelete={() => onDeleteFloor?.(floor)}
            />
          ),
          children: (
            <div className="fv2-quotationproductsheet-7578ce9763">
              <Alert
                message="Add a room to this floor before assigning items"
                type="info"
                showIcon
                action={
                  <Button size="small" onClick={() => onAddRoom?.(floor.floorId)}>
                    Add Room
                  </Button>
                }
              />
            </div>
          ),
        };
      }

      const roomTabItems = rooms.map((room) => {
        const roomKey = sectionKey(floor.floorId, room.roomId);
        const roomProducts = productsBySection[roomKey] || [];
        return {
          key: room.roomId,
          closable: false,
          label: (
            <TabLabel
              text={`🛏️ ${room.roomName}${roomProducts.length ? ` (${roomProducts.length})` : ''}`}
              onEdit={() => onEditRoom?.(floor.floorId, room)}
              onDuplicate={() => duplicateLocation(floor.floorId, room.roomId)}
              onDelete={() => onDeleteRoom?.(floor.floorId, room)}
            />
          ),
          children: (
            <SheetSection
              title={room.roomName}
              products={roomProducts}
              floors={formData.floors}
              onChangeSectionQty={updateSectionQty}
              onMoveShare={moveShare}
              onSplitShare={splitShare}
              onRemove={removeProductFromLocation}
              onAddOption={onAddOption}
              onUploadImage={onUploadImage}
              onReorder={reorderSection}
              onAddProduct={(product) =>
                addFromCatalog(product, {
                  floorId: floor.floorId,
                  floorName: floor.floorName,
                  roomId: room.roomId,
                  roomName: room.roomName,
                })
              }
            />
          ),
        };
      });

      return {
        key: floor.floorId,
        closable: false,
        label: (
          <TabLabel
            text={`🏢 ${floor.floorName}${total ? ` (${total})` : ''}`}
            onEdit={() => onEditFloor?.(floor)}
            onDuplicate={() => duplicateLocation(floor.floorId)}
            onDelete={() => onDeleteFloor?.(floor)}
          />
        ),
        children: (
          <div className="qs-floor-sheet">
            <Tabs
              activeKey={currentRoomKeyFor(floor)}
              onChange={(key) =>
                setActiveRoomTab((prev) => ({
                  ...prev,
                  [floor.floorId]: key,
                }))
              }
              onEdit={(targetKey, action) => {
                if (action === 'add') onAddRoom?.(floor.floorId);
              }}
              items={roomTabItems}
              type="editable-card"
              hideAdd={false}
              addIcon={<PlusOutlined />}
              size="small"
              className="qs-room-tabs"
            />
          </div>
        ),
      };
    }),
  ];

  return (
    <div className="qs-workbook">
      {renderCatalog(
        <div className="qs-catalog-bar">
          <Input
            prefix={<SearchOutlined />}
            placeholder="Search products to add…"
            allowClear
            onChange={(e) => onSearch(e.target.value)}
            className="qs-catalog-search"
          />
          {(searchTerm || searchResult.length > 0) && (
            <Text className="qs-catalog-list-label">
              Click "+" to add a result into the floor/room tab you're viewing. If it is already
              there, one more quantity is added.
            </Text>
          )}
          <div className="qs-catalog-list-horizontal">
            {isSearching ? (
              <Loader className="fv2-quotationproductsheet-fdc34dabd4" size="small" />
            ) : searchResult.length === 0 ? (
              <Text type="secondary" className="qs-catalog-empty-hint">
                {searchTerm ? 'No products found' : 'Type to search the catalog'}
              </Text>
            ) : (
              searchResult.map((p) => {
                const id = p.id || p.productId;
                return (
                  <CatalogItem
                    key={id}
                    product={p}
                    price={priceOf(p)}
                    onAdd={addFromCatalog}
                    alreadyAdded={addedProductIds.has(id)}
                  />
                );
              })
            )}
          </div>
        </div>,
      )}

      <div className="qs-workbook-body">
        <Tabs
          activeKey={safeActiveTab}
          onChange={setActiveTab}
          onEdit={(targetKey, action) => {
            if (action === 'add') onAddFloor?.();
          }}
          items={tabItems}
          type="editable-card"
          hideAdd={false}
          addIcon={<PlusOutlined />}
        />
      </div>
      {imageUploadProduct && (
        <QuotationProductImageModal
          product={imageUploadProduct}
          onClose={() => setImageUploadProduct(null)}
        />
      )}
    </div>
  );
}

import './Cart.styles.css';
import { duplicateQuotationLocation } from '../Quotation/duplicateQuotationLocation';
import {
  getItemLocations,
  quoteRoomGroups,
  allocatedNet,
  allocationKey,
} from '../Quotation/quoteRoomGroups';
import CartCatalog from '../Quotation/CartCatalog';
import QuotationProductImageModal from '../Quotation/QuotationProductImageModal';
import { moveUnits, roomTarget, resizeAllocation } from '../Quotation/quoteCartEdits';
import { nextSectionPriority } from '../Quotation/shareHelpers';
import useCan from '../../utils/useCan';
import SavedSiteLayoutButton from '../Quotation/SavedSiteLayoutButton';
// src/components/POS-NEW/Cart.jsx
import React, { useMemo, useState, useEffect } from 'react';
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
} from '@dnd-kit/sortable';

import { Button, Divider, Empty, Input, Select, Dropdown, Modal, Form } from 'antd';
import { toast } from 'sonner';
import {
  ArrowLeftOutlined,
  PlusOutlined,
  MoreOutlined,
  SearchOutlined,
} from '../Common/AppIcons.js';
import styled from 'styled-components';
import { v4 as uuidv4 } from 'uuid';
import './cartitem.css';
import { inr, isOptional, lineAmounts } from '../../utils/quotationMath';
import { productCompanyCode } from '../Quotation/productSyncHelpers';
import CartItemRow from '../../components/POS-NEW/CartItemRow';
import useStockAvailability from '../Stock/useStockAvailability';

import AddFloorModal from '../../components/modals/AddFloorModal';
import EditFloorModal from '../../components/modals/EditFloorModal';
import AddEditRoomModal from '../../components/modals/AddEditRoomModal';

const EmptyCartWrapper = styled.div.attrs({ className: 'fv2-cart-empty-cart-wrapper' })``;

const OptionGroupWrapper = styled.div.attrs({ className: 'fv2-cart-option-group-wrapper' })``;

/* ────────────────────── Helpers (Site Layout) ────────────────────── */

const generateFloorId = () => `fl_${uuidv4().slice(0, 8)}`;
const generateRoomId = (floorId = '') =>
  `${floorId ? floorId + '_' : 'rm_'}${uuidv4().slice(0, 8)}`;

const getItemKey = (item) => item?.productId || item?.id;

/* ────────────────────── Component ────────────────────── */

const CartTab = ({
  localCartItems = [],
  cartItems,
  quoteTotals,
  cartProductsData = [],
  mainCartItems = [],
  editPurchaseLine,
  itemDiscounts = {},
  itemDiscountTypes = {},
  itemTaxes = {},
  updatingItems = {},
  handleUpdateQuantity,
  handleRemoveItem,
  handleDiscountChange,
  handleDiscountTypeChange,
  setActiveTab,
  activeTab,
  userId,
  cartSyncReady,
  setLocalCartItems,
  handleMakeOption,
  documentType = 'quotation',
  onCartOrderChange,
  handleAssignOptionToParent,
  handleSetItemLocations,
  handleDuplicateLocationItems,

  quotationData = { floors: [] },
  quotationSite,
  handleQuotationChange = () => {},
  handleAssignItemToLocation,
}) => {
  const safeCartItems = useMemo(() => {
    return Array.isArray(localCartItems) && localCartItems.length > 0
      ? localCartItems
      : Array.isArray(cartItems)
        ? cartItems
        : [];
  }, [localCartItems, cartItems]);

  const can = useCan();
  const [optionParent, setOptionParent] = useState(null);
  const [imageProduct, setImageProduct] = useState(null);
  const isQuotationMode = documentType?.toLowerCase() === 'quotation';

  // Live stock for every product in the cart (available / reserved / incoming)
  const { stock: stockById } = useStockAvailability(safeCartItems.map((i) => i.productId || i.id));

  const lineTotal = (item) => {
    if (!item) return '0.00';
    const price = Number(item.price) || 0;
    const qty = Number(item.quantity) || 1;
    const subtotal = price * qty;

    const key = getItemKey(item);
    const discVal = Number(itemDiscounts[key]) || 0;
    const discType = itemDiscountTypes[key] || 'percent';

    const discountAmount = discType === 'percent' ? (subtotal * discVal) / 100 : discVal * qty;

    const taxPct = Number(itemTaxes[key]) || 0;
    const taxAmount = (subtotal * taxPct) / 100;

    return (subtotal - discountAmount + taxAmount).toFixed(2);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  /* ────────────────────── Grouping (main + options) ────────────────────── */

  const groupedItems = useMemo(() => {
    if (!isQuotationMode)
      return {
        grouped: safeCartItems.map((main) => ({ main, options: [] })),
        ungroupedOptions: [],
      };
    const mains = safeCartItems.filter((i) => !isOptional(i));
    const options = safeCartItems.filter(isOptional);
    const grouped = mains.map((main) => ({
      main,
      options: options.filter(
        (opt) => opt?.parentProductId === main?.productId || opt?.isOptionFor === main?.productId,
      ),
    }));

    const ungroupedOptions = options.filter((o) => !grouped.some((g) => g.options.includes(o)));
    return { grouped, ungroupedOptions };
  }, [safeCartItems, isQuotationMode]);

  /* ────────────────────── Site Layout state ────────────────────── */

  const [floorModalVisible, setFloorModalVisible] = useState(false);
  const [editFloorModal, setEditFloorModal] = useState({
    visible: false,
    floorId: null,
  });
  const [roomModal, setRoomModal] = useState({ visible: false, floorId: null });
  const [editRoomModal, setEditRoomModal] = useState({
    visible: false,
    floorId: null,
    roomId: null,
  });
  const [floorForm] = Form.useForm();
  const [roomForm] = Form.useForm();

  const [selectedFloor, setActiveFloorId] = useState(null);
  const [selectedRoom, setActiveRoomId] = useState('__all__');
  const [query, setQuery] = useState('');

  // Auto-create default floor when items are assigned
  useEffect(() => {
    if (!isQuotationMode) return;
    const currentFloors = quotationData.floors || [];
    const hasAssignments = mainCartItems.some(
      (item) => Boolean(item?.floorId) || item?.locations?.length > 0,
    );

    if (hasAssignments && currentFloors.length === 0) {
      const defaultFloor = {
        floorId: generateFloorId(),
        floorName: 'Ground Floor',
        sortOrder: 0,
        rooms: [],
      };
      handleQuotationChange('floors', [defaultFloor]);
    }
  }, [isQuotationMode, mainCartItems, quotationData.floors, handleQuotationChange]);

  /**
   * layoutTree: item can appear under multiple locations (split).
   * An item only counts as "assigned" when it has BOTH a floorId AND a
   * roomId. Anything with a floor but no room (or a room that no longer
   * exists) falls back to the single global "Unassigned" bucket — there
   * is no per-floor unassigned tab anymore.
   */
  const layoutTree = useMemo(
    () => quoteRoomGroups(quotationData.floors || [], isQuotationMode ? safeCartItems : []),
    [safeCartItems, quotationData.floors, isQuotationMode],
  );

  // Derive a valid selection even after a room or floor was removed.
  const activeFloorNode = layoutTree.floors.find((f) => f.floorId === selectedFloor);
  const activeFloorId = activeFloorNode?.floorId;
  const activeRoomId = activeFloorNode
    ? (activeFloorNode.rooms.find((r) => r.roomId === selectedRoom)?.roomId ??
      activeFloorNode.rooms[0]?.roomId)
    : selectedFloor || !layoutTree.floors.length
      ? '__all__'
      : selectedRoom;
  const byRoom = activeRoomId === '__roomsView__';

  const visibleMainItems = useMemo(() => {
    if (!isQuotationMode) return [];

    if (activeRoomId === '__global__' || !activeFloorId) {
      return layoutTree.globalUnassigned;
    }

    if (!activeFloorNode) return [];
    if (!activeRoomId) return []; // floor selected but no room chosen yet

    const room = activeFloorNode.rooms.find((r) => r.roomId === activeRoomId);
    return room ? room.items : [];
  }, [layoutTree, activeFloorId, activeFloorNode, activeRoomId, isQuotationMode]);

  /**
   * Build grouped rows for the current tab.
   * Prefer the viewItem from visibleMainItems (has _viewAssignedQty)
   * so Split portions show the correct "Here ×N" qty.
   */
  const visibleGrouped = useMemo(() => {
    if (!isQuotationMode || activeRoomId === '__all__' || byRoom) return groupedItems;

    const parents = new Map(groupedItems.grouped.map((g) => [getItemKey(g.main), g.options]));
    const grouped = visibleMainItems.map((main) => {
      const key = getItemKey(main);
      const options = parents.get(key) || [];
      parents.delete(key);
      return { main, options };
    });

    const ungroupedOptions =
      activeRoomId === '__global__' || !activeFloorId ? groupedItems.ungroupedOptions : [];

    return { grouped, ungroupedOptions };
  }, [isQuotationMode, groupedItems, visibleMainItems, activeFloorId, activeRoomId, byRoom]);

  const orderedIds = useMemo(() => {
    if (isQuotationMode) {
      const ids = [];
      visibleGrouped.grouped.forEach(({ main, options }) => {
        ids.push(allocationKey(main, main._viewIndex));
        options.forEach((opt) => ids.push(getItemKey(opt)));
      });
      visibleGrouped.ungroupedOptions.forEach((opt) => ids.push(getItemKey(opt)));
      return ids.filter(Boolean);
    } else {
      return safeCartItems.map(getItemKey);
    }
  }, [isQuotationMode, visibleGrouped, safeCartItems]);

  /**
   * Assign / reassign / clear an item's location.
   * Assignment REQUIRES both a floorId and a roomId — a floor alone is
   * not a valid assignment. Passing floorId=null clears the assignment.
   */
  const handleLocationChange = (itemId, floorId, roomId) => {
    const item =
      mainCartItems.find((i) => getItemKey(i) === itemId) ||
      safeCartItems.find((i) => getItemKey(i) === itemId);

    // Clear assignment entirely
    if (!floorId) {
      if (typeof handleSetItemLocations === 'function') {
        handleSetItemLocations(itemId, []);
      } else {
        handleAssignItemToLocation?.(
          itemId,
          null,
          null,
          null,
          null,
          null,
          null,
          item?.quantity || 1,
        );
      }
      toast.info('Location cleared');
      return;
    }

    // Floor without a room is not a valid assignment
    if (!roomId) {
      toast.error('Select both a floor and a room to assign this item');
      return;
    }

    const floor = (quotationData.floors || []).find((f) => f.floorId === floorId);
    const room = floor?.rooms?.find((r) => r.roomId === roomId);

    const assignment = [
      {
        floorId,
        roomId,
        floorName: floor?.floorName || null,
        roomName: room?.roomName || null,
        assignedQuantity: item?.quantity || 1,
      },
    ];

    if (typeof handleSetItemLocations === 'function') {
      handleSetItemLocations(itemId, assignment);
    } else {
      handleAssignItemToLocation?.(
        itemId,
        floorId,
        roomId,
        null,
        floor?.floorName || null,
        room?.roomName || null,
        null,
        item?.quantity || 1,
      );
    }

    toast.success(
      floor?.implicit || !floor?.floorName
        ? `Assigned to ${room?.roomName || 'room'}`
        : `Assigned to ${floor.floorName} › ${room?.roomName || 'room'}`,
    );
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    // Reordering only — location assignment is handled via the
    // Floor/Room selects on each row, not drag-and-drop.
    const oldIndex = orderedIds.indexOf(active.id);
    const newIndex = orderedIds.indexOf(over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const newOrderedIds = arrayMove(orderedIds, oldIndex, newIndex);

    const idToItem = new Map(safeCartItems.map((item) => [getItemKey(item), item]));

    if (isQuotationMode) {
      if (activeFloorId && activeRoomId) {
        setLocalCartItems((rows) =>
          rows.map((row) => {
            const locations = getItemLocations(row).map((l, index) => {
              const priority = newOrderedIds.indexOf(allocationKey(row, index));
              return priority < 0 ? l : { ...l, priority };
            });
            return { ...row, locations };
          }),
        );
        return;
      }
      const visibleIdSet = new Set(newOrderedIds);
      const nonVisible = safeCartItems.filter((item) => !visibleIdSet.has(getItemKey(item)));
      const reorderedVisible = newOrderedIds.map((id) => idToItem.get(id)).filter(Boolean);

      const newCartItems = [...reorderedVisible, ...nonVisible];
      const itemsWithPriority = newCartItems.map((item, index) => ({
        ...item,
        priority: index,
      }));
      onCartOrderChange?.(itemsWithPriority);
    } else {
      const newCartItems = arrayMove(safeCartItems, oldIndex, newIndex);
      const itemsWithPriority = newCartItems.map((item, index) => ({
        ...item,
        priority: index,
      }));
      onCartOrderChange?.(itemsWithPriority);
    }
  };

  /* ────────────────────── Floor / Room CRUD ────────────────────── */
  // Layout: by floor (floor → rooms) or rooms only. Rooms-only quotations keep
  // their rooms under one hidden floor (implicit: true) that is never shown.
  const IMPLICIT_FLOOR = '__rooms__';
  const allFloors = quotationData.floors || [];
  const implicitFloor = allFloors.find((f) => f.implicit);
  const roomsOnly = allFloors.length > 0 && allFloors.every((f) => f.implicit);

  const openAddRoom = () => {
    if (!allFloors.length || roomsOnly) {
      setRoomModal({
        visible: true,
        floorId: implicitFloor?.floorId || IMPLICIT_FLOOR,
      });
    } else {
      setRoomModal({
        visible: true,
        floorId: activeFloorId || allFloors[0].floorId,
      });
    }
  };

  const [duplicatingLocation, setDuplicatingLocation] = useState(false);
  const duplicateLocation = async (floorId, roomId = null) => {
    if (duplicatingLocation) return;
    setDuplicatingLocation(true);
    try {
      const result = duplicateQuotationLocation(
        quotationData.floors || [],
        safeCartItems,
        floorId,
        roomId,
        uuidv4,
      );
      await handleDuplicateLocationItems(result.products);
      handleQuotationChange('floors', result.floors);
      setActiveFloorId(result.floorId);
      setActiveRoomId(result.roomId || null);
      toast.success(
        roomId
          ? 'Room duplicated with its products'
          : 'Floor duplicated with its rooms and products',
      );
    } catch (error) {
      toast.error(error?.data?.message || error.message || 'Could not duplicate location');
    } finally {
      setDuplicatingLocation(false);
    }
  };
  const addFloor = (values) => {
    const current = quotationData.floors || [];
    if (roomsOnly && implicitFloor) {
      // first floor of a rooms-only quotation: the rooms move under it
      const named = {
        ...implicitFloor,
        implicit: false,
        floorName: values.name || 'Floor 1',
      };
      handleQuotationChange(
        'floors',
        current.map((f) => (f.floorId === implicitFloor.floorId ? named : f)),
      );
      setFloorModalVisible(false);
      floorForm.resetFields();
      setActiveFloorId(named.floorId);
      toast.success(`Rooms moved under ${named.floorName}`);
      return;
    }
    const newFloor = {
      floorId: generateFloorId(),
      floorName: values.name || `Floor ${current.length + 1}`,
      sortOrder: current.length,
      rooms: [],
    };
    handleQuotationChange('floors', [...current, newFloor]);
    setFloorModalVisible(false);
    floorForm.resetFields();
    setActiveFloorId(newFloor.floorId);
    setActiveRoomId(null);
    toast.success('Floor added');
  };

  const editFloor = (values) => {
    const updatedFloors = (quotationData.floors || []).map((f) =>
      f.floorId === editFloorModal.floorId
        ? { ...f, floorName: values.name.trim() || f.floorName }
        : f,
    );
    handleQuotationChange('floors', updatedFloors);
    toast.success('Floor updated');
    setEditFloorModal({ visible: false, floorId: null });
    floorForm.resetFields();
  };

  const showDeleteFloorConfirm = (floorId, floorName) => {
    const itemsInFloor = mainCartItems.filter((i) => {
      const locs = getItemLocations(i);
      return locs.some((l) => l.floorId === floorId);
    }).length;

    Modal.confirm({
      title: `Delete floor "${floorName}"?`,
      content: itemsInFloor
        ? `${itemsInFloor} item(s) will lose this floor assignment.`
        : 'No items assigned.',
      okText: 'Delete',
      okType: 'danger',
      onOk() {
        const updatedFloors = (quotationData.floors || [])
          .filter((f) => f.floorId !== floorId)
          .map((f, idx) => ({ ...f, sortOrder: idx }));
        handleQuotationChange('floors', updatedFloors);

        if (typeof handleSetItemLocations === 'function') {
          mainCartItems.forEach((item) => {
            const locs = getItemLocations(item).filter((l) => l.floorId !== floorId);
            if (locs.length !== getItemLocations(item).length) {
              handleSetItemLocations(getItemKey(item), locs);
            }
          });
        }

        if (activeFloorId === floorId) {
          setActiveFloorId(null);
          setActiveRoomId('__global__');
        }
        toast.success('Floor deleted');
      },
    });
  };

  const addRoom = (values) => {
    if (roomModal.floorId === IMPLICIT_FLOOR && !implicitFloor) {
      const floor = {
        floorId: IMPLICIT_FLOOR,
        floorName: '',
        implicit: true,
        sortOrder: 0,
        rooms: [],
      };
      const room = {
        roomId: generateRoomId(IMPLICIT_FLOOR),
        roomName: values.name,
        sortOrder: 0,
        type: values.type,
      };
      handleQuotationChange('floors', [{ ...floor, rooms: [room] }]);
      setRoomModal({ visible: false, floorId: null });
      roomForm.resetFields();
      setActiveFloorId(null);
      setActiveRoomId('__all__');
      toast.success('Room added');
      return;
    }
    const updatedFloors = (quotationData.floors || []).map((floor) =>
      floor.floorId === roomModal.floorId
        ? {
            ...floor,
            rooms: [
              ...(floor.rooms || []),
              {
                roomId: generateRoomId(floor.floorId),
                roomName: values.name,
                sortOrder: floor.rooms?.length || 0,
                type: values.type,
              },
            ],
          }
        : floor,
    );
    handleQuotationChange('floors', updatedFloors);
    setRoomModal({ visible: false, floorId: null });
    roomForm.resetFields();
    toast.success('Room added');
  };

  const editRoom = (values) => {
    const updatedFloors = (quotationData.floors || []).map((floor) =>
      floor.floorId === editRoomModal.floorId
        ? {
            ...floor,
            rooms: floor.rooms.map((r) =>
              r.roomId === editRoomModal.roomId
                ? { ...r, roomName: values.name.trim(), type: values.type }
                : r,
            ),
          }
        : floor,
    );
    handleQuotationChange('floors', updatedFloors);
    toast.success('Room updated');
    setEditRoomModal({ visible: false, floorId: null, roomId: null });
    roomForm.resetFields();
  };

  const showDeleteRoomConfirm = (floorId, roomId, roomName) => {
    const itemsInRoom = mainCartItems.filter((i) => {
      const locs = getItemLocations(i);
      return locs.some((l) => l.roomId === roomId);
    }).length;

    Modal.confirm({
      title: `Delete room "${roomName}"?`,
      content: itemsInRoom
        ? `${itemsInRoom} item(s) will lose this room assignment.`
        : 'No items assigned.',
      okText: 'Delete',
      okType: 'danger',
      onOk() {
        const updatedFloors = (quotationData.floors || []).map((floor) =>
          floor.floorId === floorId
            ? {
                ...floor,
                rooms: floor.rooms
                  .filter((r) => r.roomId !== roomId)
                  .map((r, idx) => ({ ...r, sortOrder: idx })),
              }
            : floor,
        );
        handleQuotationChange('floors', updatedFloors);

        if (typeof handleSetItemLocations === 'function') {
          mainCartItems.forEach((item) => {
            const locs = getItemLocations(item).map((l) =>
              l.roomId === roomId ? { ...l, roomId: null, roomName: null } : l,
            );
            const changed = getItemLocations(item).some((l) => l.roomId === roomId);
            if (changed) {
              handleSetItemLocations(getItemKey(item), locs);
            }
          });
        }

        if (activeRoomId === roomId) setActiveRoomId(null);
        toast.success('Room deleted');
      },
    });
  };

  const editItem = (id, changes) =>
    setLocalCartItems((rows) =>
      rows.map((row) => (getItemKey(row) === id ? { ...row, ...changes } : row)),
    );

  const handleUpdateAssignedQuantity = (id, qty, floorId, roomId, partial, index) => {
    const item = safeCartItems.find((row) => getItemKey(row) === id);
    if (!item) return;
    const next = resizeAllocation(item, allFloors, floorId, roomId, qty, partial, index);
    if (!next) return;
    if (next.quantity <= 0) return handleRemoveItem(null, id);
    return handleUpdateQuantity(id, next.quantity, next.locations);
  };
  const moveShare = (view, target, count) => {
    const item = safeCartItems.find((row) => getItemKey(row) === getItemKey(view));
    const source = view._viewRoomId
      ? { floorId: view._viewFloorId, roomId: view._viewRoomId, index: view._viewIndex }
      : null;
    const priority = nextSectionPriority(
      safeCartItems,
      target?.floorId ?? null,
      target?.roomId ?? null,
    );
    if (!item) return;
    try {
      const next = moveUnits(item, source, target, count, uuidv4(), priority);
      editItem(getItemKey(item), next);
      toast.success(target ? 'Moved to ' + target.roomName : 'Moved to Unassigned');
    } catch (error) {
      toast.error(error.message);
    }
  };
  const createSplitRoom = (floorId, floorName, roomName) => {
    const existing = allFloors.find((f) => f.floorId === floorId);
    const name = floorName.trim();
    if (
      !existing &&
      name &&
      allFloors.some((f) => f.floorName?.trim().toLowerCase() === name.toLowerCase())
    ) {
      toast.error('Select the existing floor to add a room.');
      return;
    }
    const floor = existing || {
      floorId: name ? generateFloorId() : IMPLICIT_FLOOR,
      implicit: !name,
      floorName: name,
      rooms: [],
      sortOrder: allFloors.length,
    };
    const rooms = floor.rooms || [];
    if (rooms.some((r) => r.roomName.trim().toLowerCase() === roomName.trim().toLowerCase())) {
      toast.error('This room already exists on that floor.');
      return;
    }
    const room = {
      roomId: generateRoomId(floor.floorId),
      roomName: roomName.trim(),
      sortOrder: rooms.length,
    };
    const updated = { ...floor, rooms: [...rooms, room] };
    handleQuotationChange(
      'floors',
      existing ? allFloors.map((f) => (f === existing ? updated : f)) : [...allFloors, updated],
    );
    return roomTarget(floor, room);
  };
  const quoteActions = {
    createSplitRoom,
    setAllocations: handleSetItemLocations,
    editItem,
    moveShare,
    addOption: (item) => {
      setOptionParent(item);
      setActiveTab('catalog');
    },
    upload: can('products', 'edit') ? setImageProduct : null,
  };

  const renderEmpty = () => (
    <EmptyCartWrapper>
      <Empty description="Your cart is empty" />
      <Button
        className="fv2-cart-29e1ad1cc5"
        type="primary"
        icon={<ArrowLeftOutlined />}
        href="/catalogue"
      >
        Continue Shopping
      </Button>
    </EmptyCartWrapper>
  );

  const priceById = new Map(
    [...(quoteTotals?.lines || []), ...(quoteTotals?.optionalLines || [])].map((line) => [
      getItemKey(line),
      line,
    ]),
  );
  const quoteAmount = (item) => {
    const key = getItemKey(item);
    const line = priceById.get(key);
    const net =
      line?.net ??
      lineAmounts({
        ...item,
        discount: itemDiscounts[key] ?? 0,
        discountType: itemDiscountTypes[key] || 'percent',
      }).net;
    return isQuotationMode ? allocatedNet(item, net) : net;
  };
  const renderCartItemRows = (grouped, ungroupedOptions, sectionId) => {
    let sno = 0;

    return (
      <>
        {grouped.map(({ main, options }) => {
          sno += 1;
          const mainSno = sno;
          return (
            <React.Fragment key={allocationKey(main, main._viewIndex)}>
              <CartItemRow
                stockInfo={stockById[main.productId || main.id]}
                item={main}
                editPurchaseLine={editPurchaseLine}
                serialNumber={mainSno}
                onUpdateAssignedQuantity={handleUpdateAssignedQuantity}
                itemDiscounts={itemDiscounts}
                itemDiscountTypes={itemDiscountTypes}
                updatingItems={updatingItems}
                handleUpdateQuantity={handleUpdateQuantity}
                handleRemoveItem={handleRemoveItem}
                handleDiscountChange={handleDiscountChange}
                handleDiscountTypeChange={handleDiscountTypeChange}
                handleMakeOption={handleMakeOption}
                lineTotal={lineTotal}
                documentType={documentType}
                dragEnabled={!sectionId && !query.trim()}
                sectionId={sectionId}
                quoteAmount={quoteAmount}
                quoteActions={quoteActions}
                mainCartItems={mainCartItems}
                handleAssignOptionToParent={handleAssignOptionToParent}
                floors={quotationData.floors || []}
                onLocationChange={handleLocationChange}
              />

              {options.map((opt) => {
                sno += 1;
                return (
                  <OptionGroupWrapper key={getItemKey(opt)}>
                    <CartItemRow
                      stockInfo={stockById[opt.productId || opt.id]}
                      item={opt}
                      serialNumber={sno}
                      itemDiscounts={itemDiscounts}
                      itemDiscountTypes={itemDiscountTypes}
                      updatingItems={updatingItems}
                      handleUpdateQuantity={handleUpdateQuantity}
                      handleRemoveItem={handleRemoveItem}
                      handleDiscountChange={handleDiscountChange}
                      handleDiscountTypeChange={handleDiscountTypeChange}
                      handleMakeOption={handleMakeOption}
                      lineTotal={lineTotal}
                      documentType={documentType}
                      dragEnabled={!sectionId && !query.trim()}
                      sectionId={sectionId}
                      quoteAmount={quoteAmount}
                      quoteActions={quoteActions}
                      mainCartItems={mainCartItems}
                      handleAssignOptionToParent={handleAssignOptionToParent}
                      floors={quotationData.floors || []}
                      onLocationChange={handleLocationChange}
                    />
                  </OptionGroupWrapper>
                );
              })}
            </React.Fragment>
          );
        })}

        {ungroupedOptions.length > 0 && isQuotationMode && (
          <>
            <Divider orientation="left">
              {sectionId ? 'Optional products (excluded)' : 'Optional items (ungrouped)'}
            </Divider>
            {ungroupedOptions.map((opt) => {
              sno += 1;
              return (
                <CartItemRow
                  key={getItemKey(opt)}
                  stockInfo={stockById[opt.productId || opt.id]}
                  item={opt}
                  serialNumber={sno}
                  itemDiscounts={itemDiscounts}
                  itemDiscountTypes={itemDiscountTypes}
                  updatingItems={updatingItems}
                  handleUpdateQuantity={handleUpdateQuantity}
                  handleRemoveItem={handleRemoveItem}
                  handleDiscountChange={handleDiscountChange}
                  handleDiscountTypeChange={handleDiscountTypeChange}
                  handleMakeOption={handleMakeOption}
                  lineTotal={lineTotal}
                  documentType={documentType}
                  dragEnabled={!sectionId && !query.trim()}
                  sectionId={sectionId}
                  quoteAmount={quoteAmount}
                  quoteActions={quoteActions}
                  mainCartItems={mainCartItems}
                  handleAssignOptionToParent={handleAssignOptionToParent}
                  floors={quotationData.floors || []}
                  onLocationChange={handleLocationChange}
                />
              );
            })}
          </>
        )}
      </>
    );
  };

  const products = new Map(cartProductsData.map((p) => [getItemKey(p), p]));
  const term = query.trim().toLowerCase();
  const matches = (item) => {
    if (!term) return true;
    const p = products.get(getItemKey(item));
    return [item, p].some(
      (row) =>
        row &&
        [row.name, row.sku, row.barcode, row.companyCode, productCompanyCode(row)]
          .join(' ')
          .toLowerCase()
          .includes(term),
    );
  };
  const filtered = visibleGrouped.grouped.filter(
    ({ main, options }) => matches(main) || options.some(matches),
  );
  const loose = visibleGrouped.ungroupedOptions.filter(matches);
  const floor = activeFloorNode || layoutTree.floors[0];
  const room = activeFloorNode?.rooms.find((r) => r.roomId === activeRoomId);
  const choose = (id, floorId = null) => {
    setActiveFloorId(floorId);
    setActiveRoomId(id);
  };
  const locationMenu = [
    {
      key: 'floor',
      label: roomsOnly ? 'Group rooms by floor' : 'Add floor',
      onClick: () => setFloorModalVisible(true),
    },
    ...(floor && !roomsOnly
      ? [
          {
            key: 'renameFloor',
            label: 'Rename floor',
            onClick: () => {
              floorForm.setFieldsValue({ name: floor.floorName });
              setEditFloorModal({ visible: true, floorId: floor.floorId });
            },
          },
          {
            key: 'copyFloor',
            label: 'Duplicate floor',
            disabled: duplicatingLocation,
            onClick: () => duplicateLocation(floor.floorId),
          },
          {
            key: 'deleteFloor',
            label: 'Delete floor',
            danger: true,
            onClick: () => showDeleteFloorConfirm(floor.floorId, floor.floorName),
          },
        ]
      : []),
    ...(room
      ? [
          {
            key: 'edit',
            label: 'Edit room',
            onClick: () => {
              roomForm.setFieldsValue({ name: room.roomName, type: room.type });
              setEditRoomModal({ visible: true, floorId: floor.floorId, roomId: room.roomId });
            },
          },
          {
            key: 'copy',
            label: 'Duplicate room',
            disabled: duplicatingLocation,
            onClick: () => duplicateLocation(floor.floorId, room.roomId),
          },
          {
            key: 'delete',
            label: 'Delete room',
            danger: true,
            onClick: () => showDeleteRoomConfirm(floor.floorId, room.roomId, room.roomName),
          },
        ]
      : []),
  ];
  const roomButton = (id, label, count, floorId) => (
    <button
      key={id}
      type="button"
      aria-pressed={activeRoomId === id}
      onClick={() => choose(id, floorId)}
    >
      {label} <b>{count}</b>
    </button>
  );
  const renderSection = (key, label, items) => {
    const rows = items.filter(matches);
    if (term && !rows.length) return null;
    return (
      <details className="quote-section" key={key} open>
        <summary>
          {label} ({rows.length}){' '}
          <strong>{inr(rows.reduce((sum, i) => sum + quoteAmount(i), 0))}</strong>
        </summary>
        {rows.length ? (
          renderCartItemRows(
            rows.map((main) => ({ main, options: [] })),
            [],
            key,
          )
        ) : (
          <p>No items assigned</p>
        )}
      </details>
    );
  };
  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={orderedIds} strategy={verticalListSortingStrategy}>
          {activeTab === 'catalog' && (
            <CartCatalog
              parent={optionParent}
              destination={isQuotationMode ? undefined : 'Purchase order'}
              target={roomTarget(floor, room)}
              items={safeCartItems}
              userId={userId}
              ready={cartSyncReady && !Object.values(updatingItems).some(Boolean)}
              setItems={setLocalCartItems}
              onClose={() => {
                setOptionParent(null);
                setActiveTab('cart');
              }}
              onAdded={() => {
                setQuery('');
                if (optionParent) choose('__all__');
              }}
            />
          )}
          {imageProduct && (
            <QuotationProductImageModal
              product={imageProduct}
              onClose={() => setImageProduct(null)}
              showResync={false}
              onUploaded={() => setActiveTab('sync')}
            />
          )}
          <div className="quote-tools">
            <Input
              prefix={<SearchOutlined />}
              placeholder="Find in cart by name, SKU or barcode"
              aria-label="Find in cart"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              allowClear
            />
            {isQuotationMode && (
              <>
                {!floor && (
                  <SavedSiteLayoutButton
                    {...quotationSite}
                    onLoad={(floors) => handleQuotationChange('floors', floors)}
                  />
                )}
                {floor && !roomsOnly && (
                  <Select
                    aria-label="Floor for rooms"
                    value={floor.floorId}
                    options={layoutTree.floors.map((f) => ({
                      label: f.floorName || 'Rooms',
                      value: f.floorId,
                    }))}
                    onChange={(id) => choose(null, id)}
                  />
                )}
                <Button icon={<PlusOutlined />} onClick={openAddRoom}>
                  Room
                </Button>
                <Dropdown trigger={['click']} menu={{ items: locationMenu }}>
                  <Button icon={<MoreOutlined />}>Layout</Button>
                </Dropdown>
              </>
            )}
          </div>
          {floor && (
            <div className="quote-rooms">
              {roomButton('__all__', 'All items', safeCartItems.length)}
              {roomButton('__roomsView__', 'By room')}
              {roomButton('__global__', 'Unassigned', layoutTree.globalUnassigned.length)}
              {floor.rooms.map((r) =>
                roomButton(r.roomId, r.roomName, r.items.length, floor.floorId),
              )}
            </div>
          )}
          <div className="quote-sheet">
            {!safeCartItems.length ? (
              renderEmpty()
            ) : byRoom ? (
              <>
                {layoutTree.floors.flatMap((f) =>
                  f.rooms.map((r) =>
                    renderSection(
                      r.roomId,
                      [f.floorName, r.roomName].filter(Boolean).join(' / '),
                      r.items,
                    ),
                  ),
                )}
                {!!layoutTree.globalUnassigned.length &&
                  renderSection('unassigned', 'Unassigned', layoutTree.globalUnassigned)}
                {renderCartItemRows(
                  [],
                  safeCartItems.filter((i) => isOptional(i) && matches(i)),
                  'options',
                )}
              </>
            ) : filtered.length || loose.length ? (
              renderCartItemRows(filtered, loose)
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  term
                    ? 'No matching products'
                    : 'No items here. Choose All items to assign products.'
                }
              />
            )}
          </div>
        </SortableContext>
      </DndContext>

      {isQuotationMode && (
        <>
          <AddFloorModal
            visible={floorModalVisible}
            onCancel={() => setFloorModalVisible(false)}
            onFinish={addFloor}
            form={floorForm}
          />
          <EditFloorModal
            visible={editFloorModal.visible}
            onCancel={() => setEditFloorModal({ visible: false, floorId: null })}
            onFinish={editFloor}
            form={floorForm}
            floorName={
              quotationData.floors?.find((f) => f.floorId === editFloorModal.floorId)?.floorName
            }
          />
          <AddEditRoomModal
            visible={roomModal.visible || editRoomModal.visible}
            isEdit={editRoomModal.visible}
            onCancel={() => {
              setRoomModal({ visible: false, floorId: null });
              setEditRoomModal({
                visible: false,
                floorId: null,
                roomId: null,
              });
            }}
            onFinish={editRoomModal.visible ? editRoom : addRoom}
            form={roomForm}
          />
        </>
      )}
    </>
  );
};

export default CartTab;

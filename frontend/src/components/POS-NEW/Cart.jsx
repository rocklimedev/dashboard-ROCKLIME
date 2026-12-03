import './Cart.styles.css';
import { duplicateQuotationLocation } from '../Quotation/duplicateQuotationLocation';
import SavedSiteLayoutButton from '../Quotation/SavedSiteLayoutButton';
// src/components/POS-NEW/Cart.jsx
import React, { useMemo, useState, useEffect, useCallback } from 'react';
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

import {
  Card,
  Button,
  Space,
  Typography,
  Divider,
  Row,
  Col,
  Empty,
  Alert,
  Tag,
  Modal,
  Form,
  Tabs,
} from 'antd';
import { toast } from 'sonner';
import {
  ArrowLeftOutlined,
  ShoppingCartOutlined,
  CheckCircleOutlined,
  PlusOutlined,
  EditOutlined,
  CopyOutlined,
  HomeOutlined,
} from '@ant-design/icons';
import styled from 'styled-components';
import { v4 as uuidv4 } from 'uuid';
import './cartitem.css';
import OrderTotal from '../../components/POS-NEW/OrderTotal';
import CartItemRow from '../../components/POS-NEW/CartItemRow';
import useStockAvailability from '../Stock/useStockAvailability';

import AddFloorModal from '../../components/modals/AddFloorModal';
import EditFloorModal from '../../components/modals/EditFloorModal';
import AddEditRoomModal from '../../components/modals/AddEditRoomModal';
import AssignItemModal from '../../components/modals/AssignItemLocation';

const { Title, Text } = Typography;

/* ────────────────────── Styled Components ────────────────────── */

const CartItemsCard = styled(Card).attrs({ className: 'fv2-cart-cart-items-card' })``;

const CartHeader = styled.div.attrs({ className: 'fv2-cart-cart-header' })``;

const CartSummaryCard = styled(Card).attrs({ className: 'fv2-cart-cart-summary-card' })``;

const CheckoutButton = styled(Button).attrs({ className: 'fv2-cart-checkout-button' })``;

const EmptyCartWrapper = styled.div.attrs({ className: 'fv2-cart-empty-cart-wrapper' })``;

const OptionGroupWrapper = styled.div.attrs({ className: 'fv2-cart-option-group-wrapper' })``;

const LayoutTabs = styled(Tabs).attrs({ className: 'fv2-cart-layout-tabs' })``;

/* ────────────────────── Helpers (Site Layout) ────────────────────── */

const generateFloorId = () => `fl_${uuidv4().slice(0, 8)}`;
const generateRoomId = (floorId = '') =>
  `${floorId ? floorId + '_' : 'rm_'}${uuidv4().slice(0, 8)}`;

const getItemLocations = (item) => {
  if (Array.isArray(item?.locations) && item.locations.length > 0) {
    return item.locations;
  }
  if (item?.floorId) {
    return [
      {
        floorId: item.floorId,
        roomId: item.roomId || null,
        assignedQuantity: item.quantity || 1,
        floorName: item.floorName,
        roomName: item.roomName,
      },
    ];
  }
  return [];
};

const getItemKey = (item) => item?.productId || item?.id;

/* ────────────────────── Component ────────────────────── */

const CartTab = ({
  localCartItems = [],
  cartItems,
  mainCartItems = [],
  optionalCartItems = [],
  subTotal = 0,
  totalDiscount = 0,
  optionalTotal = 0,
  shipping = 0,
  gst = 0,
  setGst,
  onShippingChange,
  itemDiscounts = {},
  itemDiscountTypes = {},
  itemTaxes = {},
  updatingItems = {},
  handleUpdateQuantity,
  handleRemoveItem,
  handleDiscountChange,
  handleDiscountTypeChange,
  handleTaxChange,
  setShowClearCartModal,
  setActiveTab,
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
  const [orderedIds, setOrderedIds] = useState([]);

  const safeCartItems = useMemo(() => {
    return Array.isArray(localCartItems) && localCartItems.length > 0
      ? localCartItems
      : Array.isArray(cartItems)
        ? cartItems
        : [];
  }, [localCartItems, cartItems]);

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
    const mains = safeCartItems.filter((i) => !i?.isOption && !i?.isOptionFor);
    const options = safeCartItems.filter((i) => i?.isOption || i?.isOptionFor);

    const grouped = mains.map((main) => ({
      main,
      options: options.filter(
        (opt) => opt?.parentProductId === main?.productId || opt?.isOptionFor === main?.productId,
      ),
    }));

    const ungroupedOptions = options.filter((o) => !o?.parentProductId && !o?.isOptionFor);

    return { grouped, ungroupedOptions };
  }, [safeCartItems]);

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
  const [assignModal, setAssignModal] = useState({
    visible: false,
    itemId: null,
  });

  const [floorForm] = Form.useForm();
  const [roomForm] = Form.useForm();

  const [activeFloorId, setActiveFloorId] = useState(null);
  const [activeRoomId, setActiveRoomId] = useState('__global__');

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
  }, [isQuotationMode, mainCartItems, quotationData.floors?.length, handleQuotationChange]);

  /**
   * layoutTree: item can appear under multiple locations (split).
   * An item only counts as "assigned" when it has BOTH a floorId AND a
   * roomId. Anything with a floor but no room (or a room that no longer
   * exists) falls back to the single global "Unassigned" bucket — there
   * is no per-floor unassigned tab anymore.
   */
  const layoutTree = useMemo(() => {
    const floors = quotationData.floors || [];
    const tree = floors.map((floor) => ({
      ...floor,
      rooms: (floor.rooms || []).map((room) => ({
        ...room,
        items: [],
      })),
    }));

    const globalUnassigned = [];
    const pushedToGlobal = new Set();

    const pushGlobal = (item) => {
      const key = getItemKey(item);
      if (!pushedToGlobal.has(key)) {
        globalUnassigned.push(item);
        pushedToGlobal.add(key);
      }
    };

    const sourceItems =
      mainCartItems.length > 0
        ? mainCartItems
        : safeCartItems.filter((i) => !i?.isOption && !i?.isOptionFor);

    sourceItems.forEach((item) => {
      const locs = getItemLocations(item);
      const totalQty = Number(item.quantity) || 0;
      const assignedSum = locs.reduce((s, l) => s + (Number(l.assignedQuantity) || 0), 0);

      // Fully unassigned
      if (!locs.length) {
        pushGlobal(item);
        return;
      }

      // Partial split → remaining qty also counts as unassigned
      if (assignedSum < totalQty) {
        pushGlobal({
          ...item,
          _viewAssignedQty: totalQty - assignedSum,
          _partialUnassigned: true,
        });
      }

      locs.forEach((loc) => {
        // Require BOTH floor and room — anything less is not a valid
        // assignment and shows up under the global Unassigned tab.
        if (!loc?.floorId || !loc?.roomId) {
          pushGlobal(item);
          return;
        }

        const floorNode = tree.find((f) => f.floorId === loc.floorId);
        if (!floorNode) {
          pushGlobal(item);
          return;
        }

        const roomNode = floorNode.rooms.find((r) => r.roomId === loc.roomId);
        if (!roomNode) {
          pushGlobal(item);
          return;
        }

        roomNode.items.push({
          ...item,
          _viewFloorId: loc.floorId,
          _viewRoomId: loc.roomId,
          _viewAssignedQty: Number(loc.assignedQuantity) || 0,
        });
      });
    });

    return { floors: tree, globalUnassigned };
  }, [mainCartItems, safeCartItems, quotationData.floors]);

  // Keep selection valid when floors/rooms change
  useEffect(() => {
    if (!isQuotationMode) return;
    const floors = layoutTree.floors;

    if (!floors.length) {
      setActiveFloorId(null);
      setActiveRoomId('__global__');
      return;
    }

    const floorExists = floors.some((f) => f.floorId === activeFloorId);
    if (activeFloorId && !floorExists) {
      setActiveFloorId(floors[0].floorId);
      setActiveRoomId(null);
      return;
    }

    if (activeFloorId) {
      const floor = floors.find((f) => f.floorId === activeFloorId);
      const rooms = floor?.rooms || [];
      if (!rooms.length) {
        setActiveRoomId(null);
      } else if (!rooms.some((r) => r.roomId === activeRoomId)) {
        setActiveRoomId(rooms[0].roomId);
      }
    }
  }, [layoutTree.floors, activeFloorId, activeRoomId, isQuotationMode]);

  /* ── Items visible under current floor / room ── */
  const activeFloorNode = useMemo(
    () => layoutTree.floors.find((f) => f.floorId === activeFloorId) || null,
    [layoutTree.floors, activeFloorId],
  );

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
    if (!isQuotationMode) return groupedItems;

    const viewById = new Map();
    visibleMainItems.forEach((i) => {
      const key = getItemKey(i);
      if (!viewById.has(key)) viewById.set(key, i);
    });

    const grouped = groupedItems.grouped
      .filter(({ main }) => viewById.has(getItemKey(main)))
      .map(({ main, options }) => ({
        main: viewById.get(getItemKey(main)) || main,
        options,
      }));

    const ungroupedOptions =
      activeRoomId === '__global__' || !activeFloorId ? groupedItems.ungroupedOptions : [];

    return { grouped, ungroupedOptions };
  }, [isQuotationMode, groupedItems, visibleMainItems, activeFloorId, activeRoomId]);

  // DnD ordered ids — use product id only (one row per product in a given tab)
  useEffect(() => {
    if (isQuotationMode) {
      const ids = [];
      visibleGrouped.grouped.forEach(({ main, options }) => {
        ids.push(getItemKey(main));
        options.forEach((opt) => ids.push(getItemKey(opt)));
      });
      visibleGrouped.ungroupedOptions.forEach((opt) => ids.push(getItemKey(opt)));
      setOrderedIds(ids.filter(Boolean));
    } else {
      setOrderedIds(safeCartItems.map((item) => getItemKey(item)));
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
    setOrderedIds(newOrderedIds);

    const idToItem = new Map(safeCartItems.map((item) => [getItemKey(item), item]));

    if (isQuotationMode) {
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

  const unassignedCount = useMemo(() => {
    return mainCartItems.filter((item) => {
      const totalQty = Number(item.quantity) || 0;
      const assignedQty =
        Array.isArray(item.locations) && item.locations.length > 0
          ? item.locations
              .filter((l) => l.floorId && l.roomId)
              .reduce((s, l) => s + (Number(l.assignedQuantity) || 0), 0)
          : 0;
      return assignedQty < totalQty;
    }).length;
  }, [mainCartItems]);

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
  const duplicateButton = (floorId, roomId) => (
    <Button
      size="small"
      type="text"
      icon={<CopyOutlined />}
      aria-label={roomId ? 'Duplicate room' : 'Duplicate floor'}
      title={roomId ? 'Duplicate room with products' : 'Duplicate floor with rooms and products'}
      disabled={duplicatingLocation}
      onClick={(event) => {
        event.stopPropagation();
        duplicateLocation(floorId, roomId);
      }}
    />
  );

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
      setActiveFloorId(IMPLICIT_FLOOR);
      setActiveRoomId(room.roomId);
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

  const openAssignModal = (itemId) => setAssignModal({ visible: true, itemId });

  /**
   * Split / multi-location assign from AssignItemModal.
   * assignments: [{ floorId, roomId, floorName, roomName, assignedQuantity }, ...]
   * Every assignment MUST include a roomId.
   */
  const handleMultiAssign = (itemId, assignments) => {
    if (!assignments?.length) {
      return toast.error('No assignment data received');
    }

    const missingRoom = assignments.some((a) => !a.floorId || !a.roomId);
    if (missingRoom) {
      return toast.error('Select both a floor and a room for each assignment');
    }

    const item =
      mainCartItems.find((i) => getItemKey(i) === itemId) ||
      safeCartItems.find((i) => getItemKey(i) === itemId);

    const totalQty = Number(item?.quantity) || 1;
    const assignedSum = assignments.reduce((s, a) => s + (Number(a.assignedQuantity) || 0), 0);

    if (assignedSum > totalQty) {
      return toast.error(`Assigned qty (${assignedSum}) exceeds item quantity (${totalQty})`);
    }

    let updatedFloors = [...(quotationData.floors || [])];

    assignments.forEach((ass) => {
      const floorIndex = updatedFloors.findIndex((f) => f.floorId === ass.floorId);

      if (floorIndex === -1) {
        updatedFloors.push({
          floorId: ass.floorId,
          floorName: ass.floorName || `Floor ${updatedFloors.length + 1}`,
          sortOrder: updatedFloors.length,
          rooms: [
            {
              roomId: ass.roomId,
              roomName: ass.roomName || 'Room',
              sortOrder: 0,
            },
          ],
        });
      } else {
        if (ass.floorName) {
          updatedFloors[floorIndex] = {
            ...updatedFloors[floorIndex],
            floorName: ass.floorName,
          };
        }
        const rooms = updatedFloors[floorIndex].rooms || [];
        if (!rooms.some((r) => r.roomId === ass.roomId)) {
          updatedFloors[floorIndex] = {
            ...updatedFloors[floorIndex],
            rooms: [
              ...rooms,
              {
                roomId: ass.roomId,
                roomName: ass.roomName || 'Room',
                sortOrder: rooms.length,
              },
            ],
          };
        }
      }
    });

    handleQuotationChange('floors', updatedFloors);

    if (typeof handleSetItemLocations === 'function') {
      handleSetItemLocations(itemId, assignments);
    } else if (typeof handleAssignItemToLocation === 'function') {
      assignments.forEach((ass, index) => {
        handleAssignItemToLocation(
          itemId,
          ass.floorId,
          ass.roomId,
          null,
          ass.floorName || null,
          ass.roomName || null,
          null,
          ass.assignedQuantity || 1,
          { replacePrimary: index === 0, append: index > 0 },
        );
      });
    }

    setAssignModal({ visible: false, itemId: null });
  };

  const handleUpdateAssignedQuantity = useCallback(
    (itemId, newAssignedQty, viewFloorId, viewRoomId, isPartialUnassigned) => {
      if (!itemId || newAssignedQty < 1) return;

      const item =
        mainCartItems.find((i) => getItemKey(i) === itemId) ||
        safeCartItems.find((i) => getItemKey(i) === itemId);
      if (!item) return;

      const totalQty = Number(item.quantity) || 1;
      let locs = getItemLocations(item);

      // ── Partial-unassigned view (global “Unassigned” tab) ──
      if (isPartialUnassigned) {
        const assignedSum = locs.reduce((s, l) => s + (Number(l.assignedQuantity) || 0), 0);
        const newTotal = assignedSum + newAssignedQty;
        if (newTotal !== totalQty) {
          handleUpdateQuantity?.(itemId, newTotal);
        }
        return;
      }

      // ── Concrete floor/room view ──
      if (!viewFloorId || !viewRoomId) return;

      const match = (l) => l.floorId === viewFloorId && l.roomId === viewRoomId;

      let found = false;
      const updatedLocs = locs.map((l) => {
        if (match(l)) {
          found = true;
          return { ...l, assignedQuantity: newAssignedQty };
        }
        return l;
      });

      if (!found && newAssignedQty > 0) {
        const floor = (quotationData.floors || []).find((f) => f.floorId === viewFloorId);
        const room = floor?.rooms?.find((r) => r.roomId === viewRoomId);
        updatedLocs.push({
          floorId: viewFloorId,
          roomId: viewRoomId,
          floorName: floor?.floorName || null,
          roomName: room?.roomName || null,
          assignedQuantity: newAssignedQty,
        });
      }

      const newSum = updatedLocs.reduce((s, l) => s + (Number(l.assignedQuantity) || 0), 0);

      // Raise total if the new allocation exceeds it
      if (newSum > totalQty) {
        handleUpdateQuantity?.(itemId, newSum);
      }

      // Persist the new location split (filters out zero-qty entries)
      if (typeof handleSetItemLocations === 'function') {
        handleSetItemLocations(
          itemId,
          updatedLocs.filter((l) => (Number(l.assignedQuantity) || 0) > 0),
        );
      }
    },
    [
      mainCartItems,
      safeCartItems,
      quotationData.floors,
      handleUpdateQuantity,
      handleSetItemLocations,
    ],
  );

  const renderEmpty = () => (
    <EmptyCartWrapper>
      <Empty description="Your cart is empty" />
      <Button
        className="fv2-cart-29e1ad1cc5"
        type="primary"
        icon={<ArrowLeftOutlined />}
        href="/category-selector"
      >
        Continue Shopping
      </Button>
    </EmptyCartWrapper>
  );

  const renderCartItemRows = (grouped, ungroupedOptions) => {
    let sno = 0;

    return (
      <>
        {grouped.map(({ main, options }) => {
          sno += 1;
          const mainSno = sno;
          return (
            <React.Fragment key={getItemKey(main)}>
              <CartItemRow
                stockInfo={stockById[main.productId || main.id]}
                item={main}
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
                dragEnabled={true}
                mainCartItems={mainCartItems}
                handleAssignOptionToParent={handleAssignOptionToParent}
                floors={quotationData.floors || []}
                onLocationChange={handleLocationChange}
                onSplit={(id) => openAssignModal(id)}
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
                      dragEnabled={true}
                      mainCartItems={mainCartItems}
                      handleAssignOptionToParent={handleAssignOptionToParent}
                      floors={quotationData.floors || []}
                      onLocationChange={handleLocationChange}
                      onSplit={(id) => openAssignModal(id)}
                    />
                  </OptionGroupWrapper>
                );
              })}
            </React.Fragment>
          );
        })}

        {ungroupedOptions.length > 0 && isQuotationMode && (
          <>
            <Divider orientation="left">Optional Items (Ungrouped)</Divider>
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
                  dragEnabled={true}
                  mainCartItems={mainCartItems}
                  handleAssignOptionToParent={handleAssignOptionToParent}
                  floors={quotationData.floors || []}
                  onLocationChange={handleLocationChange}
                  onSplit={(id) => openAssignModal(id)}
                />
              );
            })}
          </>
        )}
      </>
    );
  };

  /* ── Floor tabs (plain labels — no more droppables) ── */
  const floorTabItems = (() => {
    const items = layoutTree.floors.map((f) => {
      const count = f.rooms.reduce((s, r) => s + r.items.length, 0);
      return {
        key: f.floorId,
        label: (
          <Space size={4}>
            <HomeOutlined />
            <span>{f.floorName}</span>
            {duplicateButton(f.floorId)}
            <Tag className="fv2-cart-07aa95ea7b">{count}</Tag>
          </Space>
        ),
        closable: true,
      };
    });

    items.push({
      key: '__global__',
      label: (
        <Space size={4}>
          <span>Unassigned</span>
          <Tag className="fv2-cart-07aa95ea7b" color="orange">
            {layoutTree.globalUnassigned.length}
          </Tag>
        </Space>
      ),
      closable: false,
    });

    return items;
  })();

  /* ── Room tabs (plain labels — only real rooms, no floor-level "Unassigned") ── */
  const roomTabItems = (() => {
    if (!activeFloorNode) return [];

    return activeFloorNode.rooms.map((r) => ({
      key: r.roomId,
      label: (
        <Space size={4}>
          <span>{r.roomName}</span>
          {duplicateButton(activeFloorNode?.floorId || implicitFloor?.floorId, r.roomId)}
          <Tag className="fv2-cart-07aa95ea7b">{r.items.length}</Tag>
        </Space>
      ),
      closable: true,
    }));
  })();

  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={orderedIds} strategy={verticalListSortingStrategy}>
          <Row gutter={[16, 16]}>
            <Col xs={24} md={16}>
              <CartItemsCard>
                <CartHeader>
                  <Space className="fv2-cart-146690a015" wrap>
                    <Title className="fv2-cart-d2c07545a2" level={3}>
                      <ShoppingCartOutlined /> Cart ({safeCartItems.length})
                    </Title>

                    <Space wrap>
                      {isQuotationMode && (
                        <>
                          <SavedSiteLayoutButton
                            {...quotationSite}
                            disabled={Boolean(quotationData.floors?.length)}
                            onLoad={(floors) => handleQuotationChange('floors', floors)}
                          />
                          <Button
                            type="primary"
                            ghost
                            icon={<PlusOutlined />}
                            onClick={openAddRoom}
                          >
                            Add room
                          </Button>
                          <Button
                            icon={<HomeOutlined />}
                            onClick={() => setFloorModalVisible(true)}
                          >
                            {roomsOnly ? 'Group rooms by floor' : 'Add floor'}
                          </Button>
                        </>
                      )}
                      <Button danger onClick={() => setShowClearCartModal?.(true)}>
                        Clear Cart
                      </Button>
                    </Space>
                  </Space>
                  <Divider />
                </CartHeader>

                {!safeCartItems.length ? (
                  renderEmpty()
                ) : isQuotationMode ? (
                  <>
                    {roomsOnly ? (
                      <LayoutTabs
                        type="editable-card"
                        hideAdd
                        activeKey={
                          activeFloorId && activeRoomId && activeRoomId !== '__global__'
                            ? activeRoomId
                            : '__global__'
                        }
                        onChange={(key) => {
                          if (key === '__global__') {
                            setActiveFloorId(null);
                            setActiveRoomId('__global__');
                          } else {
                            setActiveFloorId(implicitFloor.floorId);
                            setActiveRoomId(key);
                          }
                        }}
                        onEdit={(targetKey, action) => {
                          if (action !== 'remove' || targetKey === '__global__') return;
                          const room = (implicitFloor.rooms || []).find(
                            (r) => r.roomId === targetKey,
                          );
                          if (room)
                            showDeleteRoomConfirm(
                              implicitFloor.floorId,
                              room.roomId,
                              room.roomName,
                            );
                        }}
                        items={[
                          ...(
                            layoutTree.floors.find((f) => f.floorId === implicitFloor.floorId)
                              ?.rooms || []
                          ).map((r) => ({
                            key: r.roomId,
                            label: (
                              <Space size={4}>
                                <span>{r.roomName}</span>
                                {duplicateButton(implicitFloor.floorId, r.roomId)}
                                <Tag className="fv2-cart-07aa95ea7b">{r.items.length}</Tag>
                              </Space>
                            ),
                            closable: true,
                          })),
                          {
                            key: '__global__',
                            label: (
                              <Space size={4}>
                                <span>Unassigned</span>
                                <Tag className="fv2-cart-07aa95ea7b" color="orange">
                                  {layoutTree.globalUnassigned.length}
                                </Tag>
                              </Space>
                            ),
                            closable: false,
                          },
                        ]}
                        tabBarExtraContent={
                          activeRoomId && activeRoomId !== '__global__' ? (
                            <Button
                              size="small"
                              icon={<EditOutlined />}
                              onClick={() => {
                                const room = (implicitFloor.rooms || []).find(
                                  (r) => r.roomId === activeRoomId,
                                );
                                if (room) {
                                  roomForm.setFieldsValue({
                                    name: room.roomName,
                                    type: room.type,
                                  });
                                  setEditRoomModal({
                                    visible: true,
                                    floorId: implicitFloor.floorId,
                                    roomId: room.roomId,
                                  });
                                }
                              }}
                            />
                          ) : null
                        }
                      />
                    ) : (
                      <>
                        <LayoutTabs
                          type="editable-card"
                          hideAdd
                          activeKey={activeFloorId || '__global__'}
                          onChange={(key) => {
                            if (key === '__global__') {
                              setActiveFloorId(null);
                              setActiveRoomId('__global__');
                            } else {
                              setActiveFloorId(key);
                              setActiveRoomId(null);
                            }
                          }}
                          onEdit={(targetKey, action) => {
                            if (action === 'remove' && targetKey !== '__global__') {
                              const floor = (quotationData.floors || []).find(
                                (f) => f.floorId === targetKey,
                              );
                              if (floor) {
                                showDeleteFloorConfirm(floor.floorId, floor.floorName);
                              }
                            }
                          }}
                          items={floorTabItems}
                          tabBarExtraContent={
                            activeFloorId ? (
                              <Space size="small">
                                <Button
                                  size="small"
                                  icon={<EditOutlined />}
                                  onClick={() => {
                                    const floor = (quotationData.floors || []).find(
                                      (f) => f.floorId === activeFloorId,
                                    );
                                    if (floor) {
                                      floorForm.setFieldsValue({
                                        name: floor.floorName,
                                      });
                                      setEditFloorModal({
                                        visible: true,
                                        floorId: floor.floorId,
                                      });
                                    }
                                  }}
                                />
                                <Button
                                  size="small"
                                  icon={<PlusOutlined />}
                                  onClick={() =>
                                    setRoomModal({
                                      visible: true,
                                      floorId: activeFloorId,
                                    })
                                  }
                                >
                                  Room
                                </Button>
                              </Space>
                            ) : null
                          }
                        />

                        {activeFloorId &&
                          (activeFloorNode?.rooms?.length ? (
                            <LayoutTabs
                              size="small"
                              type="editable-card"
                              hideAdd
                              activeKey={activeRoomId || undefined}
                              onChange={(key) => setActiveRoomId(key)}
                              onEdit={(targetKey, action) => {
                                if (action === 'remove') {
                                  const room = activeFloorNode.rooms.find(
                                    (r) => r.roomId === targetKey,
                                  );
                                  if (room) {
                                    showDeleteRoomConfirm(
                                      activeFloorId,
                                      room.roomId,
                                      room.roomName,
                                    );
                                  }
                                }
                              }}
                              items={roomTabItems}
                            />
                          ) : (
                            <Alert
                              className="fv2-cart-1f4d677ff1"
                              message="Add a room to this floor before assigning items"
                              type="info"
                              showIcon
                            />
                          ))}
                      </>
                    )}

                    {isQuotationMode &&
                      safeCartItems.length > 0 &&
                      !allFloors.some((f) => (f.rooms || []).length) && (
                        <Text className="fv2-cart-157e36f623" type="secondary">
                          Add rooms to group the quotation room by room, or leave it as one list.
                        </Text>
                      )}

                    {unassignedCount > 0 && (activeRoomId === '__global__' || !activeFloorId) && (
                      <Alert
                        className="fv2-cart-1f4d677ff1"
                        message={`${unassignedCount} item(s) not fully assigned to a location`}
                        type="warning"
                        showIcon
                      />
                    )}

                    {visibleGrouped.grouped.length === 0 &&
                    visibleGrouped.ungroupedOptions.length === 0 ? (
                      <Empty
                        className="fv2-cart-56f41f804c"
                        description={
                          activeRoomId === '__global__' || !activeFloorId
                            ? 'No unassigned items'
                            : 'No items in this room'
                        }
                      />
                    ) : (
                      renderCartItemRows(visibleGrouped.grouped, visibleGrouped.ungroupedOptions)
                    )}
                  </>
                ) : (
                  renderCartItemRows(groupedItems.grouped, groupedItems.ungroupedOptions)
                )}
              </CartItemsCard>
            </Col>

            <Col xs={24} md={8}>
              <CartSummaryCard>
                <Title level={4}>Order Summary</Title>
                <Divider />

                <OrderTotal
                  shipping={shipping}
                  discount={totalDiscount}
                  subTotal={subTotal}
                  gst={gst}
                  extraDiscount={
                    Number(quotationData.discountAmount ?? quotationData.extraDiscount) || 0
                  }
                  extraDiscountType={
                    quotationData.discountType || quotationData.extraDiscountType || 'fixed'
                  }
                  itemCount={mainCartItems.length}
                  optionalTotal={optionalTotal}
                  discountMode={isQuotationMode ? quotationData.discountMode : undefined}
                  gstBasis={quotationData.gstBasis}
                  onPricingChange={
                    isQuotationMode
                      ? (field, value) => handleQuotationChange(field, value)
                      : undefined
                  }
                  onGstChange={setGst}
                  onShippingChange={onShippingChange}
                />

                <Divider />

                <CheckoutButton
                  icon={<CheckCircleOutlined />}
                  onClick={() => setActiveTab?.('checkout')}
                  disabled={!safeCartItems.length}
                  block
                >
                  Proceed to Checkout
                </CheckoutButton>

                <Button className="fv2-cart-3f9fdd180f" block href="/category-selector">
                  Continue Shopping
                </Button>
              </CartSummaryCard>
            </Col>
          </Row>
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
          <AssignItemModal
            visible={assignModal.visible}
            onCancel={() => setAssignModal({ visible: false, itemId: null })}
            onAssign={handleMultiAssign}
            item={
              mainCartItems.find((i) => getItemKey(i) === assignModal.itemId) ||
              safeCartItems.find((i) => getItemKey(i) === assignModal.itemId)
            }
            floors={quotationData.floors || []}
          />
        </>
      )}
    </>
  );
};

export default CartTab;

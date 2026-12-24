import ModalShell from '../../components/Common/ModalShell';
import './CartLayout.styles.css';
// src/pages/quotations/CartLayout.jsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Typography, Button, Select, Drawer, Dropdown } from 'antd';
import { toast } from 'sonner';
import {
  MoreOutlined,
  DownCircleOutlined,
  FileTextOutlined,
} from '../../components/Common/AppIcons.js';
import NewOrderModal from '../../components/Orders/QuotationPicker';
import { useDispatch } from 'react-redux';

import { useGetSettingsQuery } from '../../api/settingsApi';
import QuotationCalculationMap from '../../components/Quotation/QuotationCalculationMap';
import QuotationResyncModal from '../../components/Quotation/QuotationResyncModal';
import { applyCatalogUpdates, withLocations } from '../../components/Quotation/quoteCartEdits';
import QuotationCartDetails from '../../components/Quotation/QuotationCartDetails';
import OrderTotal from '../../components/POS-NEW/OrderTotal';

import './QuotationEditor.css';
import { quotationTotals, inr } from '../../utils/quotationMath';
import CartTab from '../../components/POS-NEW/Cart';
import {
  useGetCartQuery,
  useUpdateCartMutation,
  useClearCartMutation,
  useRemoveFromCartMutation,
  cartApi,
} from '../../api/cartApi';
import useProductsData from '../../utils/useProductdata';

import { useGetProfileQuery } from '../../api/userApi';
import useAutoSave from '../../utils/useAutoSave';
import { reconcileQuotationItems } from '../../components/Quotation/quotationCartHelpers';
import QuotationCartSwitcher from '../../components/Quotation/QuotationCartSwitcher';

import { poTotals } from '../../utils/poMath';
import { purchaseLines, restorePurchaseEdits } from './purchaseLines';
const { Text } = Typography;

const documentOptions = [
  { label: 'Quotation', value: 'quotation' },
  { label: 'Order', value: 'order' },
  { label: 'Purchase Order', value: 'purchase-order' },
];

const getDocumentTypeFromPath = (pathname) => {
  const path = pathname.toLowerCase();
  if (path.includes('purchase-order')) return 'purchase-order';
  if (path.includes('order')) return 'order';
  if (path.includes('quotation')) return 'quotation';
  return 'quotation';
};

const CartLayout = ({
  children,
  quotationData = { floors: [] },
  quotationSite,
  handleQuotationChange = () => {},
  quotationWorkspace = null,
  renderToolbar,
  renderPreview,
  onAddOptional,
  onDocumentTypeChange,
  draftWorkspace = null,
}) => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  // User Info
  const { data: profileData } = useGetProfileQuery();
  const user = profileData?.user ?? {};
  const userId = user.userId;

  // State
  const [documentType, setDocumentType] = useState(() =>
    getDocumentTypeFromPath(location.pathname),
  );
  const [activeTab, setActiveTab] = useState('cart');
  const quoteEditor = documentType !== 'purchase-order';
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [pickQuotation, setPickQuotation] = useState(false);

  const activeWorkspace = draftWorkspace?.active || quotationWorkspace;
  const initialLayout = activeWorkspace?.snapshot?.layout || {};
  const [localCartItems, setLocalCartItems] = useState(initialLayout.localCartItems || []);
  const [purchaseEdits, setPurchaseEdits] = useState(() =>
    restorePurchaseEdits(activeWorkspace?.snapshot),
  );
  const [cartSyncReady, setCartSyncReady] = useState(false);
  const [showClearCartModal, setShowClearCartModal] = useState(false);

  const [itemDiscounts, setItemDiscounts] = useState(initialLayout.itemDiscounts || {});
  const [itemDiscountTypes, setItemDiscountTypes] = useState(initialLayout.itemDiscountTypes || {});
  const [itemTaxes, setItemTaxes] = useState(initialLayout.itemTaxes || {});
  const [updatingItems, setUpdatingItems] = useState({});

  const [shipping, setShipping] = useState(initialLayout.shipping || 0);
  const [gst, setGst] = useState(initialLayout.gst ?? null);
  const { data: settingsResponse } = useGetSettingsQuery();
  useEffect(() => {
    const rate = settingsResponse?.data?.quotation?.defaultGstRate;
    if (rate != null) setGst((prev) => (prev == null ? rate : prev));
  }, [settingsResponse]);

  // API
  const { data: cartData } = useGetCartQuery(userId, { skip: !userId });
  const [updateCart] = useUpdateCartMutation();
  const [clearCart, { isLoading: clearingCart }] = useClearCartMutation();
  const [removeFromCart, { isLoading: removingCartItem }] = useRemoveFromCartMutation();

  const allCartItems = useMemo(() => cartData?.cart?.items || [], [cartData]);

  // Auto Save Draft
  const DRAFT_KEY = userId ? `cart-draft-${userId}` : null;

  const draftData = useMemo(
    () => ({
      itemDiscounts,
      itemDiscountTypes,
      itemTaxes,
      shipping,
      gst,
    }),
    [itemDiscounts, itemDiscountTypes, itemTaxes, shipping, gst],
  );

  const { forceSave, loadDraft, clearDraft } = useAutoSave(
    DRAFT_KEY,
    draftData,
    2000,
    !!DRAFT_KEY && !activeWorkspace && documentType !== 'quotation',
  );

  // Restore Draft
  useEffect(() => {
    if (!userId || activeWorkspace || documentType === 'quotation') return;
    const draft = loadDraft();
    if (!draft) return;

    if (draft.itemDiscounts) setItemDiscounts(draft.itemDiscounts);
    if (draft.itemDiscountTypes) setItemDiscountTypes(draft.itemDiscountTypes);
    if (draft.itemTaxes) setItemTaxes(draft.itemTaxes);
    if (draft.shipping != null) setShipping(Number(draft.shipping) || 0);
    if (draft.gst != null) setGst(Number(draft.gst) || 0);
  }, [userId]);

  // Routing
  useEffect(() => {
    if (location.pathname === '/cart' || location.pathname === '/cart/') {
      navigate('/cart/quotation', { replace: true });
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    const currentType = getDocumentTypeFromPath(location.pathname);
    if (currentType !== documentType) {
      setDocumentType(currentType);
    }
  }, [location.pathname]);

  // Sync Server Cart → Local (preserve location + option + priority)
  useEffect(() => {
    if (!cartData) return;
    setCartSyncReady(true);
    if (!allCartItems.length) {
      setLocalCartItems([]);
      return;
    }

    setLocalCartItems((previous) => reconcileQuotationItems(allCartItems, previous));
  }, [allCartItems, cartData]);

  // ─────────────────────────────────────────────────────────────
  // MAIN vs OPTIONAL
  // ─────────────────────────────────────────────────────────────

  const mainCartItems = useMemo(() => {
    return localCartItems.filter((i) => {
      const isOptional =
        Boolean(i.isOption) || Boolean(i.isOptionFor) || (i.optionType && i.optionType !== 'main');
      return !isOptional;
    });
  }, [localCartItems]);

  const optionalCartItems = useMemo(() => {
    return localCartItems.filter((i) => {
      return (
        Boolean(i.isOption) || Boolean(i.isOptionFor) || (i.optionType && i.optionType !== 'main')
      );
    });
  }, [localCartItems]);

  const calculationCartItems = quoteEditor
    ? mainCartItems
    : purchaseLines(localCartItems, purchaseEdits);
  const purchaseTotals = quoteEditor
    ? null
    : poTotals({
        items: calculationCartItems,
        freight: draftWorkspace.parent.purchaseOrderData.freight,
      });
  const payloadCartItems = useMemo(() => localCartItems, [localCartItems]);

  const { productsData: cartProductsData } = useProductsData(mainCartItems);

  // ─────────────────────────────────────────────────────────────
  // CALCULATIONS (MAIN ONLY)
  // ─────────────────────────────────────────────────────────────

  const subTotal = useMemo(() => {
    return mainCartItems.reduce(
      (sum, i) => sum + (Number(i.price) || 0) * (Number(i.quantity) || 0),
      0,
    );
  }, [mainCartItems]);

  const totalDiscount = useMemo(() => {
    return mainCartItems.reduce((sum, item) => {
      const subtotal = (Number(item.price) || 0) * (Number(item.quantity) || 1);
      const discVal = Number(itemDiscounts[item.productId]) || 0;
      const type = itemDiscountTypes[item.productId] || 'percent';
      const disc =
        type === 'percent' ? (subtotal * discVal) / 100 : discVal * (Number(item.quantity) || 1);
      return sum + disc;
    }, 0);
  }, [mainCartItems, itemDiscounts, itemDiscountTypes]);

  const tax = useMemo(() => {
    return mainCartItems.reduce((acc, item) => {
      const subtotal = (Number(item.price) || 0) * (Number(item.quantity) || 1);
      const discVal = Number(itemDiscounts[item.productId]) || 0;
      const type = itemDiscountTypes[item.productId] || 'percent';
      const discAmt = type === 'percent' ? (subtotal * discVal) / 100 : discVal;
      const taxable = subtotal - discAmt;
      const itemTax = Number(itemTaxes[item.productId]) || 0;
      return acc + (taxable * itemTax) / 100;
    }, 0);
  }, [mainCartItems, itemDiscounts, itemDiscountTypes, itemTaxes]);

  const optionalTotal = useMemo(() => {
    return optionalCartItems.reduce(
      (sum, i) => sum + (Number(i.price) || 0) * (Number(i.quantity) || 1),
      0,
    );
  }, [optionalCartItems]);

  // Same maths as the server and the PDF: GST on the taxable value, round at the end
  const totalsCalc = useMemo(
    () =>
      purchaseTotals ??
      (quotationData.discountMode === 'advanced' && !quotationData.gstBasis
        ? { roundOff: 0, grandTotal: 0 }
        : quotationTotals({
            items: localCartItems.map((item) => ({
              ...item,
              discount: Number(itemDiscounts[item.productId]) || 0,
              discountType: itemDiscountTypes[item.productId] || 'percent',
            })),
            shipping,
            gstRate: gst,
            discountMode: quotationData.discountMode,
            gstBasis: quotationData.gstBasis,

            extraDiscount: Number(quotationData.discountAmount) || 0,
            extraDiscountType: quotationData.discountType || 'fixed',
            miscellaneousChargeItems: quotationData.miscellaneousChargeItems,
            additionalDiscount: quotationData.additionalDiscount,
            flatPrice: quotationData.flatPrice,
          })),
    [
      purchaseTotals,
      localCartItems,
      itemDiscounts,
      itemDiscountTypes,
      shipping,
      gst,
      quotationData,
    ],
  );
  const roundOff = totalsCalc.roundOff;
  const totalAmount = totalsCalc.grandTotal;

  // ─────────────────────────────────────────────────────────────
  // HANDLERS
  // ─────────────────────────────────────────────────────────────

  const handleCartOrderChange = useCallback(
    (newOrderedCart) => {
      const withPriority = newOrderedCart.map((item, index) => ({
        ...item,
        priority: index,
      }));

      setLocalCartItems(withPriority);

      dispatch(
        cartApi.util.updateQueryData('getCart', userId, (draft) => {
          if (!draft?.cart?.items) return;
          withPriority.forEach((item) => {
            const existing = draft.cart.items.find((i) => i.productId === item.productId);
            if (existing) existing.priority = item.priority;
          });
        }),
      );
    },
    [userId, dispatch],
  );

  const snapshot = {
    parent: quoteEditor
      ? draftWorkspace.parent
      : {
          ...draftWorkspace.parent,
          purchaseOrderData: {
            ...draftWorkspace.parent.purchaseOrderData,
            items: calculationCartItems.map(
              ({ productId, quantity, unitPrice, discount, discountType }) => ({
                productId,
                quantity,
                unitPrice,
                discount,
                discountType,
              }),
            ),
          },
        },
    layout: { ...draftData, localCartItems },
  };
  const handleDocumentTypeChange = (newType) => {
    if (draftWorkspace) {
      draftWorkspace
        .onAction('document', snapshot, draftWorkspace.workspace.activeId, {
          documentType: newType,
        })
        .catch((error) =>
          toast.error(
            error?.data?.message || 'Could not switch carts. Your current cart is still open.',
          ),
        );
      return;
    }
    if (onDocumentTypeChange) {
      onDocumentTypeChange(newType);
      return;
    }
    setDocumentType(newType);
    const routeMap = {
      quotation: '/cart/quotation',
      order: '/cart/order',
      'purchase-order': '/cart/purchase-order',
    };
    navigate(routeMap[newType], { replace: true });
  };

  const handleDuplicateLocationItems = async (nextItems) => {
    const changed = nextItems.filter((item) =>
      localCartItems.some(
        (old) => old.productId === item.productId && Number(old.quantity) !== Number(item.quantity),
      ),
    );
    const applied = [];
    try {
      for (const item of changed) {
        await updateCart({
          userId,
          productId: item.productId,
          quantity: Number(item.quantity),
        }).unwrap();
        applied.push(item);
      }
      setLocalCartItems(nextItems);
    } catch (error) {
      for (const item of applied) {
        const old = localCartItems.find((p) => p.productId === item.productId);
        await updateCart({ userId, productId: item.productId, quantity: Number(old.quantity) })
          .unwrap()
          .catch(() => {});
      }
      throw error;
    }
  };

  const handleUpdateQuantity = useCallback(
    async (productId, newQty, roomLocations) => {
      if (!userId || newQty < 1) return;
      setUpdatingItems((prev) => ({ ...prev, [productId]: true }));

      // A room edit already identifies the allocation to change. Wait for the server
      // before committing it, rather than trimming a different room's quantity.
      if (roomLocations) {
        try {
          await updateCart({ userId, productId, quantity: newQty }).unwrap();
          setLocalCartItems((rows) =>
            rows.map((i) =>
              i.productId === productId
                ? withLocations({ ...i, quantity: newQty }, roomLocations)
                : i,
            ),
          );
        } catch (err) {
          toast.error(err?.data?.message || 'Failed to update room quantity');
        } finally {
          setUpdatingItems((prev) => ({ ...prev, [productId]: false }));
        }
        return;
      }
      // Clamp locations if total assigned > new qty
      setLocalCartItems((prev) =>
        prev.map((item) => {
          if ((item.productId || item.id) !== productId) return item;
          const locs = Array.isArray(item.locations) ? item.locations : [];
          if (!locs.length) return item;

          let remaining = Number(newQty) || 1;
          const clamped = locs
            .map((l) => {
              const q = Math.min(Number(l.assignedQuantity) || 0, remaining);
              remaining -= q;
              return { ...l, assignedQuantity: q };
            })
            .filter((l) => (Number(l.assignedQuantity) || 0) > 0);

          const primary = clamped[0] || null;
          return {
            ...item,
            locations: clamped,
            floorId: primary?.floorId || null,
            roomId: primary?.roomId || null,
            floorName: primary?.floorName || null,
            roomName: primary?.roomName || null,
            assignedQuantity: primary?.assignedQuantity ?? newQty,
          };
        }),
      );

      try {
        await updateCart({
          userId,
          productId,
          quantity: Number(newQty),
        }).unwrap();
      } catch (err) {
        toast.error(err?.data?.message || 'Failed to update quantity');
      } finally {
        setUpdatingItems((prev) => ({ ...prev, [productId]: false }));
      }
    },
    [userId, updateCart],
  );

  const handleRemoveItem = useCallback(
    async (e, productId) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      if (!userId) return toast.error('User not logged in');

      dispatch(
        cartApi.util.updateQueryData('getCart', userId, (draft) => {
          draft.cart.items = draft.cart.items.filter((i) => i.productId !== productId);
        }),
      );

      setItemDiscounts((prev) => {
        const { [productId]: _, ...rest } = prev;
        return rest;
      });
      setItemDiscountTypes((prev) => {
        const { [productId]: _, ...rest } = prev;
        return rest;
      });
      setItemTaxes((prev) => {
        const { [productId]: _, ...rest } = prev;
        return rest;
      });

      try {
        await removeFromCart({ userId, productId }).unwrap();
      } catch (err) {
        toast.error(err?.data?.message || 'Failed to remove item');
      }
    },
    [userId, dispatch, removeFromCart],
  );

  /**
   * Single location assign (Floor/Room dropdowns).
   * replacePrimary (default) → one location entry.
   * append → multi-location fallback when handleSetItemLocations is missing.
   */
  const handleAssignItemToLocation = useCallback(
    (
      itemId,
      floorId,
      roomId = null,
      areaId = null,
      floorName = null,
      roomName = null,
      areaName = null,
      assignedQuantity = null,
      options = {},
    ) => {
      if (!itemId) return;

      const { replacePrimary = true, append = false } = options;

      setLocalCartItems((prev) =>
        prev.map((item) => {
          const currentId = item.id || item.productId;
          if (currentId !== itemId) return item;

          const qty = assignedQuantity ?? item.quantity ?? 1;

          if (!floorId) {
            return {
              ...item,
              floorId: null,
              roomId: null,
              areaId: null,
              floorName: null,
              roomName: null,
              areaName: null,
              assignedQuantity: qty,
              locations: [],
            };
          }

          const newLoc = {
            floorId,
            roomId: roomId || null,
            areaId: areaId || null,
            floorName: floorName || null,
            roomName: roomName || null,
            areaName: areaName || null,
            assignedQuantity: qty,
          };

          let nextLocations;
          if (append) {
            const existing = Array.isArray(item.locations) ? [...item.locations] : [];
            const idx = existing.findIndex(
              (l) => l.floorId === floorId && (l.roomId || null) === (roomId || null),
            );
            if (idx >= 0) {
              existing[idx] = { ...existing[idx], ...newLoc };
            } else {
              existing.push(newLoc);
            }
            nextLocations = existing;
          } else if (replacePrimary) {
            nextLocations = [newLoc];
          } else {
            nextLocations = item.locations || [newLoc];
          }

          return {
            ...item,
            floorId,
            roomId: roomId || null,
            areaId: areaId || null,
            floorName: floorName || item.floorName || null,
            roomName: roomName || item.roomName || null,
            areaName: areaName || item.areaName || null,
            assignedQuantity: qty,
            locations: nextLocations,
          };
        }),
      );

      if (floorId) {
        toast.success(
          floorName
            ? `Assigned to ${floorName}${roomName ? ` › ${roomName}` : ''}`
            : `Assigned to ${roomName || 'room'}`,
        );
      } else {
        toast.info('Location cleared');
      }
    },
    [],
  );

  /**
   * Replace the product’s room allocations.
   * locations: [{ floorId, roomId, floorName, roomName, assignedQuantity }, ...]
   * Sum of assignedQuantity must be ≤ item.quantity.
   */
  const handleSetItemLocations = useCallback((itemId, locations = []) => {
    if (!itemId) return;

    setLocalCartItems((prev) => {
      const target = prev.find((i) => (i.productId || i.id) === itemId);
      if (!target) return prev;

      const totalQty = Number(target.quantity) || 1;
      const normalized = (locations || [])
        .filter((l) => l?.floorId)
        .map((l) => ({
          shareId: l.shareId,
          priority: l.priority,
          floorId: l.floorId,
          roomId: l.roomId || null,
          areaId: l.areaId || null,
          floorName: l.floorName || null,
          roomName: l.roomName || null,
          areaName: l.areaName || null,
          assignedQuantity: Number(l.assignedQuantity) || 1,
        }));

      const assignedSum = normalized.reduce((s, l) => s + (Number(l.assignedQuantity) || 0), 0);

      if (assignedSum > totalQty) {
        toast.error(`Assigned qty (${assignedSum}) exceeds item quantity (${totalQty})`);
        return prev;
      }

      const primary = normalized[0] || null;

      return prev.map((item) => {
        if ((item.productId || item.id) !== itemId) return item;
        return {
          ...item,
          floorId: primary?.floorId || null,
          roomId: primary?.roomId || null,
          areaId: primary?.areaId || null,
          floorName: primary?.floorName || null,
          roomName: primary?.roomName || null,
          areaName: primary?.areaName || null,
          assignedQuantity: primary?.assignedQuantity ?? item.quantity ?? 1,
          locations: normalized,
        };
      });
    });
  }, []);

  const handleMakeOption = useCallback(
    (productId, optionType, parentProductId = null) => {
      if (!userId) return toast.error('User not logged in');

      dispatch(
        cartApi.util.updateQueryData('getCart', userId, (draft) => {
          const item = draft.cart.items.find((i) => i.productId === productId);
          if (!item) return;

          if (optionType === null || optionType === 'main') {
            item.isOption = false;
            item.isOptionFor = null;
            item.optionType = null;
            item.parentProductId = null;
          } else {
            item.isOption = true;
            item.isOptionFor = parentProductId || null;
            item.optionType = optionType;
            item.parentProductId = parentProductId || null;
          }
        }),
      );

      setLocalCartItems((prev) =>
        prev.map((item) => {
          if (item.productId !== productId) return item;

          if (optionType === null || optionType === 'main') {
            return {
              ...item,
              isOption: false,
              isOptionFor: null,
              optionType: null,
              parentProductId: null,
            };
          }
          return {
            ...item,
            isOption: true,
            isOptionFor: parentProductId || null,
            optionType,
            parentProductId: parentProductId || null,
          };
        }),
      );

      toast.info(optionType ? `Item marked as ${optionType}` : 'Item reset to main product');
    },
    [userId, dispatch],
  );

  const getParentName = useCallback(
    (parentProductId) => {
      if (!parentProductId) return 'Unknown';
      const parentItem = localCartItems.find((i) => i.productId === parentProductId);
      return parentItem?.name || parentItem?.productId?.slice(0, 8) || 'Unknown';
    },
    [localCartItems],
  );

  const handleAssignOptionToParent = useCallback(
    (optionProductId, parentProductId) => {
      if (!optionProductId) return;

      setLocalCartItems((prev) =>
        prev.map((item) => {
          if (item.productId === optionProductId) {
            return {
              ...item,
              isOption: true,
              isOptionFor: parentProductId,
              parentProductId,
              optionType: item.optionType || 'addon',
            };
          }
          return item;
        }),
      );

      dispatch(
        cartApi.util.updateQueryData('getCart', userId, (draft) => {
          const item = draft.cart?.items?.find((i) => i.productId === optionProductId);
          if (item) {
            item.isOption = true;
            item.isOptionFor = parentProductId;
            item.parentProductId = parentProductId;
            item.optionType = item.optionType || 'addon';
          }
        }),
      );

      toast.success('Optional item attached to main product');
    },
    [userId, dispatch],
  );

  const handleDiscountChange = useCallback(
    (productId, value) => setItemDiscounts((prev) => ({ ...prev, [productId]: value ?? 0 })),
    [],
  );

  const handleDiscountTypeChange = useCallback(
    (productId, newType) => {
      setItemDiscountTypes((prev) => {
        const currentType = prev[productId] || 'percent';
        const currentValue = itemDiscounts[productId] || 0;
        let newValue = currentValue;

        if (currentType !== newType && currentValue > 0) {
          const item = localCartItems.find((i) => i.productId === productId);
          if (item) {
            const subtotal = (item.price || 0) * (quoteEditor ? 1 : item.quantity || 1);
            if (newType === 'fixed' && currentType === 'percent') {
              newValue = (subtotal * currentValue) / 100;
            } else if (newType === 'percent' && currentType === 'fixed') {
              newValue = subtotal > 0 ? (currentValue / subtotal) * 100 : 0;
            }
          }
        }

        setItemDiscounts((d) => ({ ...d, [productId]: newValue }));
        return { ...prev, [productId]: newType };
      });
    },
    [itemDiscounts, localCartItems, quoteEditor],
  );

  const handleTaxChange = useCallback(
    (productId, value) =>
      setItemTaxes((prev) => ({
        ...prev,
        [productId]: value >= 0 ? value : 0,
      })),
    [],
  );

  const handleClearCart = useCallback(async () => {
    if (!userId) return toast.error('User not logged in!');
    try {
      await clearCart({ userId }).unwrap();
      setLocalCartItems([]);
      setItemDiscounts({});
      setItemDiscountTypes({});
      setItemTaxes({});
      setPurchaseEdits({});
      setShipping(0);
      setGst(settingsResponse?.data?.quotation?.defaultGstRate ?? null);
      if (documentType !== 'quotation') clearDraft();
      setShowClearCartModal(false);
      toast.success('Cart cleared successfully');
    } catch (e) {
      toast.error(e?.data?.message || 'Failed to clear cart');
    }
  }, [userId, clearCart, clearDraft, documentType, settingsResponse]);

  const switchingDisabled =
    !!draftWorkspace &&
    (draftWorkspace.busy ||
      !cartSyncReady ||
      clearingCart ||
      removingCartItem ||
      Object.values(updatingItems).some(Boolean));
  const editPurchaseLine = (id, patch) => {
    if (patch.quantity != null) {
      handleUpdateQuantity(id, patch.quantity);
      patch = { ...patch, quantity: undefined };
    }
    setPurchaseEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };
  const removePurchaseLine = (id) => {
    setPurchaseEdits((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    handleRemoveItem(null, id);
  };
  // Common Props
  const commonProps = {
    cartSyncReady,
    editPurchaseLine,
    removePurchaseLine,
    switchingDisabled,
    localCartItems,
    mainCartItems,
    optionalCartItems,
    calculationCartItems,
    payloadCartItems,
    cartProductsData,
    subTotal,
    totalDiscount,
    tax,
    optionalTotal: quoteEditor ? (totalsCalc.optionalTotal ?? optionalTotal) : optionalTotal,
    shipping,
    gst,
    totalAmount,
    roundOff,
    itemDiscounts,
    itemDiscountTypes,
    itemTaxes,
    updatingItems,
    activeTab,
    setActiveTab,
    documentType: quoteEditor ? 'quotation' : documentType,
    handleUpdateQuantity,
    handleRemoveItem,
    handleAssignItemToLocation,
    handleSetItemLocations,
    handleDuplicateLocationItems,
    handleDiscountChange,
    handleDiscountTypeChange,
    handleTaxChange,
    setShipping,
    setGst,
    setLocalCartItems,
    setShowClearCartModal,
    handleClearCart,
    userId,
    handleMakeOption,
    getParentName,
    forceSave,
    clearDraft,
    handleAssignOptionToParent,
    onCartOrderChange: handleCartOrderChange,
    quotationData,
    quotationSite,
    handleQuotationChange,
  };

  return (
    <div className="page-wrapper">
      <div className="content quote-editor">
        <div className="quote-top">
          <Select
            aria-label="Document type"
            value={documentType}
            options={documentOptions}
            disabled={switchingDisabled}
            onChange={handleDocumentTypeChange}
          />
          <Button onClick={() => setDraftsOpen(true)}>
            Drafts ({draftWorkspace.workspace.drafts.length})
          </Button>
          {renderToolbar(commonProps)}
          {documentType === 'order' && (
            <Button icon={<FileTextOutlined />} onClick={() => setPickQuotation(true)}>
              Choose quotation
            </Button>
          )}
          {!quoteEditor ? (
            <Button
              danger
              disabled={!localCartItems.length || switchingDisabled}
              onClick={() => setShowClearCartModal(true)}
            >
              Clear cart
            </Button>
          ) : (
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  {
                    key: 'map',
                    label: 'Calculation map',
                    disabled: !localCartItems.length,
                    onClick: () => setActiveTab('map'),
                  },
                  {
                    key: 'sync',
                    label: 'Resync prices and images',
                    disabled: !localCartItems.length,
                    onClick: () => setActiveTab('sync'),
                  },
                  { key: 'optional', label: 'Add optional product', onClick: onAddOptional },

                  {
                    key: 'clear',
                    label: 'Clear cart',
                    danger: true,
                    disabled: !localCartItems.length,
                    onClick: () => setShowClearCartModal(true),
                  },
                ],
              }}
            >
              <Button aria-label="Cart actions" icon={<MoreOutlined />} />
            </Dropdown>
          )}
        </div>
        <NewOrderModal open={pickQuotation} onClose={() => setPickQuotation(false)} />

        {draftWorkspace && (
          <QuotationCartSwitcher
            {...draftWorkspace}
            open={draftsOpen}
            onClose={() => setDraftsOpen(false)}
            documentType={documentType}
            ready={
              cartSyncReady &&
              !clearingCart &&
              !removingCartItem &&
              !Object.values(updatingItems).some(Boolean)
            }
            snapshot={snapshot}
          />
        )}

        <CartTab
          {...commonProps}
          quoteTotals={totalsCalc}
          {...(!quoteEditor && {
            localCartItems: calculationCartItems,
            itemDiscounts: Object.fromEntries(
              calculationCartItems.map((i) => [i.productId, i.discount]),
            ),
            itemDiscountTypes: Object.fromEntries(
              calculationCartItems.map((i) => [i.productId, i.discountType]),
            ),
            handleDiscountChange: (id, discount) => editPurchaseLine(id, { discount }),
            handleDiscountTypeChange: (id, discountType) => editPurchaseLine(id, { discountType }),
            handleUpdateQuantity: (id, quantity) => editPurchaseLine(id, { quantity }),
            handleRemoveItem: (_, id) => removePurchaseLine(id),
          })}
        />
        <div className="quote-footer">
          {purchaseTotals ? (
            <>
              <span>{calculationCartItems.length} items</span>
              <div className="quote-values">
                <span>
                  Subtotal <b>{inr(purchaseTotals.subTotal)}</b>
                </span>
                <span>
                  Line discount <b>{inr(purchaseTotals.discount)}</b>
                </span>
                <span>
                  Freight <b>{inr(purchaseTotals.freight)}</b>
                </span>
              </div>
              <Button className="quote-total" type="text" onClick={() => setActiveTab('checkout')}>
                Total {inr(purchaseTotals.grandTotal)} <DownCircleOutlined />
              </Button>
            </>
          ) : (
            <>
              <span>
                {mainCartItems.length} items
                {optionalCartItems.length ? ' + ' + optionalCartItems.length + ' optional' : ''}
              </span>
              {!totalsCalc.lines && (
                <Select
                  aria-label="GST basis"
                  placeholder="GST basis"
                  options={[
                    { label: 'GST inclusive', value: 'inclusive' },
                    { label: 'GST exclusive', value: 'exclusive' },
                  ]}
                  onChange={(v) => handleQuotationChange('gstBasis', v)}
                />
              )}
              {totalsCalc.lines && (
                <div className="quote-values">
                  <span>
                    MRP <b>{inr(subTotal)}</b>
                  </span>
                  <span>
                    Line discount <b>{inr(totalsCalc.lineDiscount)}</b>
                  </span>
                  <span>
                    GST {totalsCalc.gstInclusive ? 'included' : ''}{' '}
                    <b>{inr(totalsCalc.gstAmount)}</b>
                  </span>
                </div>
              )}
              <Button className="quote-total" type="text" onClick={() => setActiveTab('pricing')}>
                {totalsCalc.lines ? 'Total ' + inr(totalAmount) : 'Pricing'} <DownCircleOutlined />
              </Button>
            </>
          )}
          <Button
            type="primary"
            disabled={!localCartItems.length || switchingDisabled}
            onClick={() => setActiveTab('checkout')}
          >
            Review
          </Button>
        </div>
        <Drawer
          title={
            purchaseTotals
              ? 'Review purchase order'
              : documentType === 'order'
                ? 'Review quotation for dispatch'
                : 'Review quotation'
          }
          width="min(1050px, 100vw)"
          open={activeTab === 'checkout'}
          onClose={() => setActiveTab('cart')}
          rootClassName="quote-drawer"
        >
          <fieldset disabled={draftWorkspace.busy}>{children(commonProps)}</fieldset>
        </Drawer>
        {quoteEditor && (
          <>
            <Drawer
              title="Pricing & adjustments"
              width="min(520px, 100vw)"
              open={activeTab === 'pricing'}
              onClose={() => setActiveTab('cart')}
              rootClassName="quote-drawer"
            >
              <fieldset disabled={draftWorkspace.busy}>
                <QuotationCartDetails
                  data={quotationData}
                  onChange={handleQuotationChange}
                  items={localCartItems}
                  setItems={setLocalCartItems}
                />
                <OrderTotal
                  items={localCartItems.map((item) => ({
                    ...item,
                    discount: Number(itemDiscounts[item.productId]) || 0,
                    discountType: itemDiscountTypes[item.productId] || 'percent',
                  }))}
                  subTotal={subTotal}
                  shipping={shipping}
                  gst={gst}
                  discount={totalDiscount}
                  extraDiscount={Number(quotationData.discountAmount) || 0}
                  extraDiscountType={quotationData.discountType || 'fixed'}
                  discountMode={quotationData.discountMode}
                  gstBasis={quotationData.gstBasis}
                  miscellaneousChargeItems={quotationData.miscellaneousChargeItems}
                  additionalDiscount={quotationData.additionalDiscount}
                  flatPrice={quotationData.flatPrice}
                  itemCount={mainCartItems.length}
                  optionalTotal={totalsCalc.optionalTotal ?? optionalTotal}
                  onPricingChange={handleQuotationChange}
                  onGstChange={setGst}
                  onShippingChange={setShipping}
                />
              </fieldset>
            </Drawer>
            {activeTab === 'map' && (
              <QuotationCalculationMap
                open
                onClose={() => setActiveTab('cart')}
                formData={{
                  ...quotationData,
                  gst,
                  shippingAmount: shipping,
                  extraDiscount: quotationData.discountAmount,
                  extraDiscountType: quotationData.discountType,
                  products: localCartItems.map((i) => ({
                    ...i,
                    qty: i.quantity,
                    sellingPrice: i.price,
                    discount: itemDiscounts[i.productId] ?? 0,
                    discountType: itemDiscountTypes[i.productId] || 'percent',
                  })),
                }}
              />
            )}
            {activeTab === 'sync' && (
              <QuotationResyncModal
                open
                products={localCartItems.map((i) => ({ ...i, sellingPrice: i.price }))}
                onCancel={() => setActiveTab('cart')}
                onApply={(updates) => {
                  setLocalCartItems((rows) => applyCatalogUpdates(rows, updates));
                  setActiveTab('cart');
                }}
              />
            )}
            {renderPreview(commonProps)}
          </>
        )}
        <ModalShell
          title="Confirm Clear Cart"
          open={showClearCartModal}
          onOk={handleClearCart}
          onCancel={() => setShowClearCartModal(false)}
          okText="Clear"
          okButtonProps={{ danger: true }}
        >
          <Text>Are you sure you want to clear all items from your cart?</Text>
        </ModalShell>
      </div>
    </div>
  );
};

export default CartLayout;

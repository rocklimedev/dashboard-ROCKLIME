const register = require('./credit-note-register');
// controllers/order-credit-note.controller.js

const { Order, OrderCreditNote, OrderCreditNoteItem, Product, Customer } = require('../../models');

const { Op } = require('sequelize');

const logActivity = require('../../utils/activityLogger');
const logOrderActivity = require('./order-activity-logger');
const { sendNotification } = require('../engagement/notification.controller');
const { uploadToFtp } = require('../../middleware/upload');

// Assume an admin user ID or system channel for notifications
// Who receives order notifications meant for "the admin". Set ADMIN_USER_ID in .env.
const ADMIN_USER_ID = process.env.ADMIN_USER_ID || null;
const stock = require('../stock/stock.service');

const sendErrorResponse = (res, status, message, details = null) => {
  const response = { message };
  if (details) response.details = details;
  return res.status(status).json(response);
};

// ============================================================
// HELPERS
// ============================================================

const roundMoney = (value) => {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
};

const uploadCreditNoteFile = async (file) => {
  if (!file || !file.buffer) return null;

  return uploadToFtp(file.buffer, file.originalname, {
    remoteDir: '/invoice_pdfs',
  });
};

// Stock moves through the stock engine (modules/stock/stock.service.js).

const getReturnedQuantityMap = async (orderId, transaction) => {
  const creditNotes = await OrderCreditNote.findAll({
    where: {
      orderId,
      status: {
        [Op.ne]: 'CANCELED',
      },
    },
    include: [
      {
        model: OrderCreditNoteItem,
        as: 'items',
      },
    ],
    transaction,
  });

  const returnedMap = {};

  for (const note of creditNotes) {
    for (const item of note.items || []) {
      const productId = item.productId;

      if (!productId) continue;

      returnedMap[productId] = (returnedMap[productId] || 0) + Number(item.quantity || 0);
    }
  }

  return returnedMap;
};

/**
 * Get the quantity originally ordered.
 */
const getOrderedQuantityMap = (order) => {
  const map = {};

  for (const product of order.products || []) {
    const productId = product.id || product.productId;

    if (!productId) continue;

    map[productId] = (map[productId] || 0) + Number(product.quantity || 0);
  }

  return map;
};

/**
 * Determine whether the entire order has been returned.
 */
const isOrderFullyReturned = ({ orderedQuantityMap, returnedQuantityMap }) => {
  const productIds = Object.keys(orderedQuantityMap);

  if (productIds.length === 0) {
    return false;
  }

  return productIds.every((productId) => {
    const ordered = Number(orderedQuantityMap[productId] || 0);
    const returned = Number(returnedQuantityMap[productId] || 0);

    return returned >= ordered;
  });
};

/**
 * Items arrive as an array (JSON body) or a JSON string (multipart form).
 */
const parseItems = (rawItems) => {
  if (Array.isArray(rawItems)) return rawItems;
  if (typeof rawItems === 'string') {
    try {
      const parsed = JSON.parse(rawItems);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
};

/**
 * Find product information inside Order.products.
 */
const getOrderProduct = (order, productId) => {
  return (order.products || []).find(
    (product) => String(product.id || product.productId) === String(productId),
  );
};

// ============================================================
// CREATE CREDIT NOTE
// ============================================================

exports.createOrderCreditNote = async (req, res) => {
  const transaction = await Order.sequelize.transaction();

  try {
    const orderId = req.params.id;

    const {
      reason,
      // accept both new and legacy field names from the client
      remarks: remarksRaw,
      notes: notesLegacy,
      creditNoteNumber: creditNoteNumberRaw,
      creditNoteNo: creditNoteNoLegacy,
    } = req.body;

    const remarks = remarksRaw ?? notesLegacy ?? null;
    let finalCreditNoteNumber = String(creditNoteNumberRaw || creditNoteNoLegacy || '').trim();
    if (
      finalCreditNoteNumber.length > 100 ||
      String(reason || '').length > 1000 ||
      String(remarks || '').length > 4000
    ) {
      await transaction.rollback();
      return sendErrorResponse(res, 400, 'Credit note number, reason or remarks are too long');
    }

    const items = parseItems(req.body.items);

    // --------------------------------------------------------
    // BASIC VALIDATION
    // --------------------------------------------------------

    if (!orderId) {
      await transaction.rollback();
      return sendErrorResponse(res, 400, 'orderId is required');
    }

    if (!items || items.length === 0) {
      await transaction.rollback();
      return sendErrorResponse(res, 400, 'At least one return item is required');
    }

    const generate = req.body.documentMode === 'generate';
    if (!req.file && !generate) {
      await transaction.rollback();
      return sendErrorResponse(res, 400, 'Credit note document is required');
    }
    const date = req.body.creditNoteDate;
    if (
      date &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date)
    ) {
      await transaction.rollback();
      return sendErrorResponse(res, 400, 'Invalid credit note date');
    }
    const creditNoteDate = date ? new Date(date + 'T12:00:00.000Z') : new Date();

    try {
      await transaction.sequelize.query("SET LOCAL lock_timeout = '10s'", {
        transaction,
      });
    } catch (_) {
      // Non-Postgres dialects (or restricted permissions) may reject
      // this; it's a best-effort safety net, not a hard requirement.
    }

    // --------------------------------------------------------
    // FIND ORDER
    // --------------------------------------------------------

    const order = await Order.findByPk(orderId, {
      include: [
        {
          model: Customer,
          as: 'customer',
        },
      ],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!order) {
      await transaction.rollback();
      return sendErrorResponse(res, 404, 'Order not found');
    }

    // --------------------------------------------------------
    // ORDER RETURN VALIDATION
    // --------------------------------------------------------

    const allowedStatuses = register.eligible;

    if (!allowedStatuses.includes(order.status)) {
      await transaction.rollback();
      return sendErrorResponse(
        res,
        400,
        `Credit note cannot be created for order in ${order.status} status`,
      );
    }

    if (!order.products || !Array.isArray(order.products)) {
      await transaction.rollback();
      return sendErrorResponse(res, 400, 'Order has no products to return');
    }

    // --------------------------------------------------------
    // CREDIT NOTE NUMBER
    // --------------------------------------------------------

    if (finalCreditNoteNumber) {
      const existing = await OrderCreditNote.findOne({
        where: {
          creditNoteNumber: finalCreditNoteNumber,
        },
        transaction,
      });

      if (existing) {
        await transaction.rollback();
        return sendErrorResponse(res, 400, 'Credit note number already exists');
      }
    } else {
      finalCreditNoteNumber = `CN-${order.orderNo}-${Date.now()}`;
    }

    // --------------------------------------------------------
    // EXISTING RETURNED QUANTITIES
    // --------------------------------------------------------

    const returnedQuantityMap = await getReturnedQuantityMap(order.id, transaction);

    // --------------------------------------------------------
    // ORDERED QUANTITIES
    // --------------------------------------------------------

    const orderedQuantityMap = getOrderedQuantityMap(order);
    const dispatched = await register.dispatched(order.id, transaction);

    // --------------------------------------------------------
    // PREVENT DUPLICATE PRODUCT LINES
    // --------------------------------------------------------

    const requestedProductIds = new Set();

    const sortedItems = [...items].sort((a, b) =>
      String(a.productId || a.id).localeCompare(String(b.productId || b.id)),
    );

    const validatedItems = [];

    for (const item of sortedItems) {
      const productId = item.productId || item.id;
      const quantity = Number(item.quantity);

      if (!productId) {
        await transaction.rollback();
        return sendErrorResponse(res, 400, 'Each return item requires productId');
      }

      if (requestedProductIds.has(String(productId))) {
        await transaction.rollback();
        return sendErrorResponse(res, 400, `Duplicate product in credit note: ${productId}`);
      }

      requestedProductIds.add(String(productId));

      if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        await transaction.rollback();
        return sendErrorResponse(res, 400, `Invalid return quantity for product ${productId}`);
      }

      if (!orderedQuantityMap[productId]) {
        await transaction.rollback();
        return sendErrorResponse(res, 400, `Product ${productId} does not belong to this order`);
      }

      const alreadyReturned = Number(returnedQuantityMap[productId] || 0);
      const orderedQuantity = Number(orderedQuantityMap[productId] || 0);
      const remainingReturnable = Math.max(
        0,
        Math.min(orderedQuantity, dispatched.get(productId) || 0) - alreadyReturned,
      );

      if (quantity > remainingReturnable) {
        await transaction.rollback();
        return sendErrorResponse(
          res,
          400,
          `Cannot return ${quantity} of product ${productId}. Only ${remainingReturnable} remaining quantity is returnable.`,
        );
      }

      // ------------------------------------------------------
      // PRODUCT
      // ------------------------------------------------------

      const product = await Product.findByPk(productId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!product) {
        await transaction.rollback();
        return sendErrorResponse(res, 404, `Product not found: ${productId}`);
      }

      // ------------------------------------------------------
      // ORIGINAL ORDER LINE
      // ------------------------------------------------------

      const orderProduct = getOrderProduct(order, productId);

      if (!orderProduct) {
        await transaction.rollback();
        return sendErrorResponse(res, 400, `Product ${productId} is not present in the order`);
      }

      const price = Number(item.price ?? orderProduct.price ?? 0);
      const discount = Number(item.discount ?? orderProduct.discount ?? 0);
      const discountType = item.discountType || orderProduct.discountType || 'percent';
      const tax = Number(item.tax ?? orderProduct.tax ?? 0);

      let unitNetPrice = price;

      if (discountType === 'percent') {
        unitNetPrice = price * (1 - discount / 100);
      } else {
        unitNetPrice = price - discount;
      }

      if (unitNetPrice < 0) {
        unitNetPrice = 0;
      }

      const lineTotal = roundMoney(unitNetPrice * quantity);

      validatedItems.push({
        productId,
        productCode:
          orderProduct.productCode ||
          orderProduct.product_code ||
          product.product_code ||
          product.productCode ||
          null,
        name: orderProduct.name || product.name || 'Unknown Product',
        quantity,
        price,
        discount,
        discountType,
        tax,
        total: lineTotal,
        reason: item.reason || null,
        productRecord: product,
      });
    }

    // --------------------------------------------------------
    // TOTAL CREDIT VALUE / QUANTITY
    // --------------------------------------------------------

    const creditAmount = roundMoney(
      validatedItems.reduce((sum, item) => sum + Number(item.total || 0), 0),
    );

    const totalQuantity = validatedItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);

    if (!Number.isFinite(creditAmount) || creditAmount <= 0) {
      await transaction.rollback();
      return sendErrorResponse(res, 400, 'Credit note amount must be greater than zero');
    }

    // --------------------------------------------------------
    // CREATE CREDIT NOTE HEADER
    // --------------------------------------------------------

    let document = req.file;
    if (generate) {
      const company = await require('../settings/settings.service').getSetting('company');
      const pdf = await require('../documents/generate')({
        typeCode: 'credit_note',
        note: {
          number: finalCreditNoteNumber,
          date: creditNoteDate.toISOString().slice(0, 10),
          company: company.legalName || company.name,
          customer: order.customer?.name || order.customer?.companyName || '',
          orderNo: order.orderNo,
          items: validatedItems.map(
            ({ productCode, name, price, quantity, discount, discountType, total }) => ({
              productCode,
              name,
              price,
              quantity,
              discount,
              discountType,
              total,
            }),
          ),
          total: creditAmount,
          reason,
          remarks,
        },
      });
      document = { buffer: Buffer.from(pdf.buffer), originalname: pdf.filename };
    }
    const creditNoteLink = await uploadCreditNoteFile(document);
    if (!creditNoteLink) throw new Error('Credit note storage failed');

    const creditNote = await OrderCreditNote.create(
      {
        orderId: order.id,
        orderNo: order.orderNo,
        creditNoteNumber: finalCreditNoteNumber,
        creditNoteLink,
        creditNoteDate,
        reason: reason || null,
        remarks,
        totalQuantity,
        totalAmount: creditAmount,
        status: 'ISSUED',
        createdBy: req.user?.userId || order.createdBy,
      },
      {
        transaction,
      },
    );

    // --------------------------------------------------------
    // CREATE CREDIT NOTE ITEMS
    // --------------------------------------------------------

    for (const item of validatedItems) {
      await OrderCreditNoteItem.create(
        {
          creditNoteId: creditNote.id,
          orderId: order.id,
          productId: item.productId,
          productCode: item.productCode,
          name: item.name,
          quantity: item.quantity,
          price: item.price,
          discount: item.discount,
          discountType: item.discountType,
          tax: item.tax,
          total: item.total,
          reason: item.reason,
        },
        {
          transaction,
        },
      );
    }

    // --------------------------------------------------------
    // RESTORE ONLY RETURNED STOCK (inside the transaction)
    // --------------------------------------------------------

    // Returned pieces go back on hand; pieces marked damaged go to Damaged.
    const damagedById = Object.fromEntries(
      (items || []).map((i) => [
        String(i.productId || i.id),
        Math.max(Number(i.damagedQuantity ?? (i.condition === 'damaged' ? i.quantity : 0)) || 0, 0),
      ]),
    );
    for (const item of validatedItems) {
      const bad = Math.min(damagedById[String(item.productId)] || 0, item.quantity);
      await stock.returnIn(
        {
          productId: item.productId,
          quantity: item.quantity - bad,
          damaged: bad,
          ref: {
            type: 'CREDIT_NOTE',
            id: creditNote.id,
            no: creditNote.creditNoteNumber || order.orderNo,
          },
          userId: req.user?.userId || null,
          reason: `Customer return on order ${order.orderNo}`,
          key: `RETURN:${creditNote.id}:${item.productId}`,
        },
        { t: transaction },
      );
    }

    // --------------------------------------------------------
    // CALCULATE NEW RETURNED QUANTITIES
    // --------------------------------------------------------

    const newReturnedQuantityMap = {
      ...returnedQuantityMap,
    };

    for (const item of validatedItems) {
      newReturnedQuantityMap[item.productId] =
        Number(newReturnedQuantityMap[item.productId] || 0) + Number(item.quantity);
    }

    // --------------------------------------------------------
    // DETERMINE ORDER STATUS
    // --------------------------------------------------------

    const fullyReturned = isOrderFullyReturned({
      orderedQuantityMap,
      returnedQuantityMap: newReturnedQuantityMap,
    });

    const oldStatus = order.status;

    if (fullyReturned) {
      order.status = 'RETURNED';
    } else if (oldStatus === 'DELIVERED' || oldStatus === 'RETURNED') {
      // Keep the delivery state when only part of the order has been returned.
      order.status = 'PARTIALLY_DELIVERED';
    }

    await order.save({
      transaction,
    });

    // --------------------------------------------------------
    // GENERIC ACTIVITY LOG
    // --------------------------------------------------------

    await logActivity({
      userId: req.user?.userId || order.createdBy,
      contextTag: 'SALES',
      subContext: 'ORDER',
      action: 'CREATE_CREDIT_NOTE',
      entityId: order.id,
      entityName: order.orderNo,
      description: `Credit note ${finalCreditNoteNumber} created for order ${order.orderNo}`,
      metadata: {
        orderNo: order.orderNo,
        creditNoteId: creditNote.id,
        creditNoteNumber: finalCreditNoteNumber,
        creditAmount,
        statusChange: {
          from: oldStatus,
          to: order.status,
        },
        items: validatedItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          total: item.total,
        })),
        stockRestored: true,
        fullyReturned,
      },
      req,
      transaction,
    });

    // --------------------------------------------------------
    // COMMIT
    // --------------------------------------------------------

    await transaction.commit();

    const createdCreditNote = await OrderCreditNote.findByPk(creditNote.id, {
      include: [
        {
          model: OrderCreditNoteItem,
          as: 'items',
        },
      ],
    });

    res.status(201).json({
      message: 'Credit note created successfully',
      creditNote: createdCreditNote,
      order: {
        id: order.id,
        orderNo: order.orderNo,
        status: order.status,
      },
      returnSummary: {
        creditAmount,
        fullyReturned,
        items: validatedItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          total: item.total,
        })),
      },
    });

    const withTimeout = (promise, ms = 5000) =>
      Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('notification timeout')), ms)),
      ]);

    const recipients = new Set(
      [order.createdBy, order.assignedUserId, order.secondaryUserId].filter(Boolean),
    );

    for (const userId of recipients) {
      withTimeout(
        sendNotification({
          userId,
          title: `Credit Note #${finalCreditNoteNumber}`,
          message: `Credit note ${finalCreditNoteNumber} created for order #${order.orderNo}. Returned amount: ${creditAmount}.`,
        }),
      ).catch((notifyErr) => console.error('Credit note notification failed:', notifyErr));
    }

    if (ADMIN_USER_ID) {
      withTimeout(
        sendNotification({
          userId: ADMIN_USER_ID,
          title: `Credit Note #${finalCreditNoteNumber}`,
          message: `Credit note ${finalCreditNoteNumber} created for order #${order.orderNo}.`,
        }),
      ).catch((notifyErr) => console.error('Credit note admin notification failed:', notifyErr));
    }

    return;
  } catch (err) {
    try {
      await transaction.rollback();
    } catch (rollbackError) {
      console.error('Credit note rollback failed', rollbackError.message);
    }

    console.error('Create Order Credit Note Error:', err);

    return sendErrorResponse(
      res,
      err.status || 500,
      err.status ? err.message : 'Failed to create credit note',
      err.message,
    );
  }
};

// ============================================================
// GET CREDIT NOTE BY ID
// ============================================================

exports.getOrderCreditNoteById = async (req, res) => {
  try {
    const { creditNoteId, id } = req.params;
    const targetId = creditNoteId || id;

    const creditNote = await OrderCreditNote.findByPk(targetId, {
      include: [
        {
          model: OrderCreditNoteItem,
          as: 'items',
        },
        {
          model: Order,
          as: 'order',
          include: [
            {
              model: Customer,
              as: 'customer',
            },
          ],
        },
      ],
    });

    if (!creditNote || (req.params.orderId && creditNote.orderId !== req.params.orderId)) {
      return sendErrorResponse(res, 404, 'Credit note not found');
    }

    return res.status(200).json({
      message: 'Credit note fetched successfully',
      creditNote,
      invoices: await register.invoices(creditNote.orderId),
    });
  } catch (err) {
    console.error('Get Order Credit Note Error:', err);

    return sendErrorResponse(res, 500, 'Failed to fetch credit note', err.message);
  }
};

// ============================================================
// GET ALL CREDIT NOTES FOR ORDER
// ============================================================

exports.getOrderCreditNotes = async (req, res) => {
  try {
    const { orderId } = req.params;

    const order = await Order.findByPk(orderId);

    if (!order) {
      return sendErrorResponse(res, 404, 'Order not found');
    }

    const creditNotes = await OrderCreditNote.findAll({
      where: {
        orderId,
      },
      include: [
        {
          model: OrderCreditNoteItem,
          as: 'items',
        },
      ],
      order: [['createdAt', 'DESC']],
    });

    return res.status(200).json({
      message: 'Order credit notes fetched successfully',
      order: {
        id: order.id,
        orderNo: order.orderNo,
        status: order.status,
      },
      count: creditNotes.length,
      creditNotes,
    });
  } catch (err) {
    console.error('Get Order Credit Notes Error:', err);

    return sendErrorResponse(res, 500, 'Failed to fetch order credit notes', err.message);
  }
};

// ============================================================
// GET RETURNABLE QUANTITIES FOR AN ORDER

exports.getOrderReturnableItems = async (req, res) => {
  const transaction = await Order.sequelize.transaction();

  try {
    const { orderId } = req.params;

    const order = await Order.findByPk(orderId, {
      include: [
        {
          model: Customer,
          as: 'customer',
        },
      ],
      transaction,
    });

    if (!order) {
      await transaction.rollback();
      return sendErrorResponse(res, 404, 'Order not found');
    }

    const allowedStatuses = register.eligible;

    if (!allowedStatuses.includes(order.status)) {
      await transaction.rollback();
      return sendErrorResponse(
        res,
        400,
        `Order is not eligible for return in ${order.status} status`,
      );
    }

    const returnedQuantityMap = await getReturnedQuantityMap(order.id, transaction);

    const dispatched = await register.dispatched(orderId, transaction);
    const ordered = getOrderedQuantityMap(order);
    const seen = new Set();
    const returnableItems = [];

    for (const product of order.products || []) {
      const productId = product.id || product.productId;

      if (!productId) continue;

      if (seen.has(productId)) continue;
      seen.add(productId);
      const orderedQuantity = ordered[productId];
      const dispatchedQuantity = dispatched.get(productId) || 0;
      const returnedQuantity = Number(returnedQuantityMap[productId] || 0);
      const remainingQuantity = Math.max(
        0,
        Math.min(orderedQuantity, dispatchedQuantity) - returnedQuantity,
      );

      returnableItems.push({
        productId,
        name: product.name || 'Unknown Product',
        imageUrl: product.imageUrl || product.image || null,
        productCode: product.productCode || product.product_code,
        orderedQuantity,
        dispatchedQuantity,
        returnedQuantity,
        remainingQuantity,
        price: Number(product.price || 0),
        discount: Number(product.discount || 0),
        discountType: product.discountType || 'percent',
        returnable: remainingQuantity > 0,
      });
    }

    await transaction.commit();

    return res.status(200).json({
      message: 'Returnable items fetched successfully',
      invoices: await register.invoices(orderId),
      order: {
        id: order.id,
        orderNo: order.orderNo,
        status: order.status,
        customer: order.customer?.name || null,
        customerId: order.createdFor,
        company: order.customer?.companyName,
        phone: order.customer?.mobileNumber,
      },
      items: returnableItems,
      canReturn: returnableItems.some((item) => item.returnable),
    });
  } catch (err) {
    try {
      await transaction.rollback();
    } catch (rollbackError) {
      console.error('Credit note rollback failed', rollbackError.message);
    }

    console.error('Get Returnable Order Items Error:', err);

    return sendErrorResponse(res, 500, 'Failed to fetch returnable items', err.message);
  }
};

// ============================================================
// CANCEL CREDIT NOTE
// ============================================================

exports.cancelOrderCreditNote = async (req, res) => {
  const transaction = await Order.sequelize.transaction();

  try {
    const { creditNoteId, id } = req.params;
    const targetId = creditNoteId || id;

    const creditNote = await OrderCreditNote.findByPk(targetId, {
      include: [
        {
          model: OrderCreditNoteItem,
          as: 'items',
        },
        {
          model: Order,
          as: 'order',
        },
      ],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!creditNote || (req.params.orderId && creditNote.orderId !== req.params.orderId)) {
      await transaction.rollback();
      return sendErrorResponse(res, 404, 'Credit note not found');
    }

    if (creditNote.status === 'CANCELED') {
      await transaction.rollback();
      return sendErrorResponse(res, 400, 'Credit note is already canceled');
    }

    const order = creditNote.order;

    if (!order) {
      await transaction.rollback();
      return sendErrorResponse(res, 404, 'Original order not found');
    }

    // --------------------------------------------------------
    // REMOVE THE PREVIOUS STOCK RESTORATION
    // --------------------------------------------------------

    const productUpdates = (creditNote.items || []).map((item) => ({
      productId: item.productId,
      quantity: Number(item.quantity || 0),
    }));

    const productsForReduction = [];

    for (const item of productUpdates) {
      const product = await Product.findByPk(item.productId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!product) {
        await transaction.rollback();
        return sendErrorResponse(res, 404, `Product not found: ${item.productId}`);
      }

      productsForReduction.push({
        productId: item.productId,
        quantityToReduce: item.quantity,
        productRecord: product,
      });
    }

    // Undo the return in stock (the ledger shows what came back as good/damaged)
    const { StockLedger } = require('../../models');
    for (const item of productsForReduction) {
      const earlier = await StockLedger.findAll({
        where: {
          refType: 'CREDIT_NOTE',
          refId: String(creditNote.id),
          productId: item.productId,
          movement: 'RETURN',
        },
        transaction,
      });
      const good = earlier.length
        ? earlier.reduce((s, l) => s + Number(l.onHandChange), 0)
        : item.quantityToReduce;
      const bad = earlier.reduce((s, l) => s + Number(l.damagedChange), 0);
      try {
        await stock.returnOut(
          {
            productId: item.productId,
            quantity: good,
            damaged: bad,
            ref: {
              type: 'CREDIT_NOTE',
              id: creditNote.id,
              no: creditNote.creditNoteNumber || order.orderNo,
            },
            userId: req.user?.userId || null,
            reason: `Credit note cancelled on order ${order.orderNo}`,
            key: `RETURN-CANCEL:${creditNote.id}:${item.productId}`,
          },
          { t: transaction },
        );
      } catch (stockErr) {
        await transaction.rollback();
        return sendErrorResponse(res, stockErr.status || 409, stockErr.message);
      }
    }

    // --------------------------------------------------------
    // CANCEL CREDIT NOTE
    // --------------------------------------------------------

    creditNote.status = 'CANCELED';

    await creditNote.save({
      transaction,
    });

    // --------------------------------------------------------
    // RECALCULATE ORDER RETURN STATUS
    // --------------------------------------------------------

    const returnedQuantityMap = await getReturnedQuantityMap(order.id, transaction);

    const orderedQuantityMap = getOrderedQuantityMap(order);

    const fullyReturned = isOrderFullyReturned({
      orderedQuantityMap,
      returnedQuantityMap,
    });

    const oldStatus = order.status;

    if (fullyReturned) {
      order.status = 'RETURNED';
    } else if (oldStatus === 'RETURNED' || oldStatus === 'PARTIALLY_DELIVERED') {
      const { OrderDispatch } = require('../../models');
      const pending = await OrderDispatch.count({
        where: { orderId: order.id, status: 'DISPATCHED' },
        transaction,
      });
      const delivered = await OrderDispatch.count({
        where: { orderId: order.id, status: 'DELIVERED' },
        transaction,
      });
      if (pending && !delivered) order.status = 'DISPATCHED';
      else if (pending || Object.values(returnedQuantityMap).some((qty) => qty > 0))
        order.status = 'PARTIALLY_DELIVERED';
      else order.status = 'DELIVERED';
    }

    await order.save({
      transaction,
    });

    // --------------------------------------------------------
    // ORDER ACTIVITY
    // --------------------------------------------------------

    await logOrderActivity({
      orderId: order.id,
      orderNo: order.orderNo,
      action: 'ORDER_CREDIT_NOTE_CANCELED',
      description: `Credit note ${creditNote.creditNoteNumber} canceled for order ${order.orderNo}`,
      oldValue: {
        status: oldStatus,
        creditNoteStatus: 'ISSUED',
      },
      newValue: {
        status: order.status,
        creditNoteStatus: 'CANCELED',
      },
      performedBy: req.user?.userId || order.createdBy,
      metadata: {
        creditNoteId: creditNote.id,
        creditNoteNumber: creditNote.creditNoteNumber,
        amount: creditNote.totalAmount,
        stockRestoredReversed: true,
      },
      req,
      transaction,
    });

    await transaction.commit();

    return res.status(200).json({
      message: 'Credit note canceled successfully',
      creditNote,
      order: {
        id: order.id,
        orderNo: order.orderNo,
        status: order.status,
      },
    });
  } catch (err) {
    try {
      await transaction.rollback();
    } catch (rollbackError) {
      console.error('Credit note rollback failed', rollbackError.message);
    }

    console.error('Cancel Order Credit Note Error:', err);

    return sendErrorResponse(res, 500, 'Failed to cancel credit note', err.message);
  }
};

// ============================================================
// UPDATE CREDIT NOTE

exports.updateCreditNote = async (req, res) => {
  const transaction = await Order.sequelize.transaction();

  try {
    const { orderId, creditNoteId } = req.params;
    const { creditNoteNumber, reason, remarks, status } = req.body;

    const creditNote = await OrderCreditNote.findOne({
      where: {
        id: creditNoteId,
        orderId,
      },
      include: [
        {
          model: OrderCreditNoteItem,
          as: 'items',
        },
        {
          model: Order,
          as: 'order',
        },
      ],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!creditNote || (req.params.orderId && creditNote.orderId !== req.params.orderId)) {
      await transaction.rollback();
      return sendErrorResponse(res, 404, 'Credit note not found for this order');
    }

    if (creditNote.status === 'CANCELED') {
      await transaction.rollback();
      return sendErrorResponse(res, 400, 'Canceled credit notes cannot be updated');
    }

    // --------------------------------------------------------
    // CREDIT NOTE NUMBER
    // --------------------------------------------------------

    if (creditNoteNumber && creditNoteNumber !== creditNote.creditNoteNumber) {
      const existing = await OrderCreditNote.findOne({
        where: {
          creditNoteNumber,
          id: {
            [Op.ne]: creditNote.id,
          },
        },
        transaction,
      });

      if (existing) {
        await transaction.rollback();
        return sendErrorResponse(res, 400, 'Credit note number already exists');
      }

      creditNote.creditNoteNumber = creditNoteNumber;
    }

    // --------------------------------------------------------
    // UPDATE BASIC FIELDS
    // --------------------------------------------------------

    if (reason !== undefined) {
      creditNote.reason = reason || null;
    }

    if (remarks !== undefined) {
      creditNote.remarks = remarks || null;
    }

    // --------------------------------------------------------
    // STATUS
    // --------------------------------------------------------
    //
    // Only safe status transitions here. CANCELED must go
    // through cancelOrderCreditNote() because cancellation
    // also reverses stock.
    //
    // --------------------------------------------------------

    if (status !== undefined) {
      const allowedStatuses = ['DRAFT', 'ISSUED', 'RECEIVED'];

      if (!allowedStatuses.includes(status)) {
        await transaction.rollback();
        return sendErrorResponse(res, 400, `Invalid credit note status: ${status}`);
      }

      creditNote.status = status;
    }

    await creditNote.save({
      transaction,
    });

    // --------------------------------------------------------
    // ACTIVITY
    // --------------------------------------------------------

    const userId = req.user?.userId || creditNote.createdBy || creditNote.order?.createdBy;

    await logOrderActivity({
      orderId: creditNote.orderId,
      orderNo: creditNote.orderNo,
      action: 'ORDER_CREDIT_NOTE_UPDATED',
      description: `Credit note ${creditNote.creditNoteNumber} updated for order ${creditNote.orderNo}`,
      oldValue: null,
      newValue: {
        creditNoteId: creditNote.id,
        creditNoteNumber: creditNote.creditNoteNumber,
        reason: creditNote.reason,
        remarks: creditNote.remarks,
        status: creditNote.status,
      },
      performedBy: userId,
      metadata: {
        creditNoteId: creditNote.id,
        creditNoteNumber: creditNote.creditNoteNumber,
      },
      req,
      transaction,
    });

    await transaction.commit();

    const updatedCreditNote = await OrderCreditNote.findByPk(creditNote.id, {
      include: [
        {
          model: OrderCreditNoteItem,
          as: 'items',
        },
      ],
    });

    return res.status(200).json({
      message: 'Credit note updated successfully',
      creditNote: updatedCreditNote,
    });
  } catch (err) {
    try {
      await transaction.rollback();
    } catch (rollbackError) {
      console.error('Credit note rollback failed', rollbackError.message);
    }

    console.error('Update Credit Note Error:', err);

    return sendErrorResponse(res, 500, 'Failed to update credit note', err.message);
  }
};

// ============================================================
// UPLOAD / REPLACE CREDIT NOTE DOCUMENT

exports.uploadCreditNoteDocument = async (req, res) => {
  try {
    const { orderId, creditNoteId } = req.params;

    if (!req.file) {
      return sendErrorResponse(res, 400, 'Credit note document is required');
    }

    const creditNote = await OrderCreditNote.findOne({
      where: {
        id: creditNoteId,
        orderId,
      },
    });

    if (!creditNote || (req.params.orderId && creditNote.orderId !== req.params.orderId)) {
      return sendErrorResponse(res, 404, 'Credit note not found for this order');
    }

    if (creditNote.status === 'CANCELED') {
      return sendErrorResponse(res, 400, 'Cannot upload document to a canceled credit note');
    }

    // --------------------------------------------------------
    // UPLOAD FILE
    // --------------------------------------------------------
    //
    // req.file only has a `buffer` (multer memoryStorage), so it
    // has to actually be shipped to FTP here to get a public URL.
    // --------------------------------------------------------

    let documentUrl;

    try {
      documentUrl = await uploadCreditNoteFile(req.file);
    } catch (uploadErr) {
      console.error('Credit note file upload failed:', uploadErr);
      return sendErrorResponse(
        res,
        500,
        'Failed to upload credit note document',
        uploadErr.message,
      );
    }

    if (!documentUrl) {
      return sendErrorResponse(res, 500, 'File upload did not return a URL');
    }

    creditNote.creditNoteLink = documentUrl;

    await creditNote.save();

    await logOrderActivity({
      orderId: creditNote.orderId,
      orderNo: creditNote.orderNo,
      action: 'ORDER_CREDIT_NOTE_DOCUMENT_UPLOADED',
      description: `Credit note document uploaded for ${creditNote.creditNoteNumber}`,
      oldValue: null,
      newValue: {
        creditNoteId: creditNote.id,
        creditNoteNumber: creditNote.creditNoteNumber,
        creditNoteLink: documentUrl,
      },
      performedBy: req.user?.userId || creditNote.createdBy,
      metadata: {
        creditNoteId: creditNote.id,
        creditNoteNumber: creditNote.creditNoteNumber,
        documentUrl,
      },
      req,
    });

    return res.status(200).json({
      message: 'Credit note document uploaded successfully',
      creditNote: {
        id: creditNote.id,
        orderId: creditNote.orderId,
        orderNo: creditNote.orderNo,
        creditNoteNumber: creditNote.creditNoteNumber,
        creditNoteLink: creditNote.creditNoteLink,
      },
    });
  } catch (err) {
    console.error('Upload Credit Note Document Error:', err);

    return sendErrorResponse(res, 500, 'Failed to upload credit note document', err.message);
  }
};

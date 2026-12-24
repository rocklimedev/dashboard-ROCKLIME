const { getSetting } = require('../settings/settings.service');
const { resolveGstRate } = require('../../lib/quotationPricing');
const {
  configuredDocumentExportFilename: documentExportFilename,
} = require('../../lib/documentExportFilename');
const { v4: uuidv4 } = require('uuid');
const moment = require('moment');
const { Op } = require('sequelize');
const sequelize = require('../../config/database');
const { Product, Quotation, Customer, User } = require('../../models');
const QuotationItem = require('./models/quotation-item.model'); // MongoDB model
const QuotationVersion = require('./models/quotation-version.model');
const { ActivityLog } = require('../../models');
const logActivity = require('../../utils/activityLogger');
const {
  normalizeCharges,
  lineAmounts,
  quotationTotals,
  pricingFromRecord,
} = require('../../lib/quotationMath');
const { sendNotification } = require('../engagement/notification.controller');
const pipeline = require('./pipeline');
const { createListScope } = require('./quotation-list-scope');
const quotationListScope = createListScope({ Quotation, Product, QuotationItem });
const { resolveQuotationType } = require('./quotation-type');
const { saveSiteLayout, latestSiteLayout, layoutFloors } = require('./quotation-site-layout');
const { quotationProducts } = require('../../lib/quotationProducts');

// META_SLUGS (same as you have in your Cart controller)
const META_SLUGS = {
  sellingPrice: '9ba862ef-f993-4873-95ef-1fef10036aa5',
  companyCode: 'd11da9f9-3f2e-4536-8236-9671200cca4a',
  barcode: '4ded1cb3-5d31-42e8-90ec-a381a6ab1e35',
  productGroup: '81cd6d76-d7d2-4226-b48e-6704e6224c2b',
};

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

// A share is either Unassigned ("::") or a concrete floor+room pair.
const locKey = (l) => (l.floorId && l.roomId ? `${l.floorId}::${l.roomId}` : '::');

/**
 * Cleans a product's locations[].
 * - Bare-floor shares collapse to Unassigned (floorId/roomId = null)
 * - Unassigned shares are KEPT (the old code dropped them)
 * - Legacy shares with the same floor+room are merged; identified splits remain separate
 * - Missing priority inherits the product priority, never a hard 0
 * - Under-assigned quantity is topped up as an Unassigned share, so the
 *   shares always add up to `quantity` (which drives the price)
 * - Over-assigned quantity throws
 * Returns null for products with no location info at all (e.g. options).
 */
function normalizeLocations(p, totalQuantity, floors = []) {
  const src =
    Array.isArray(p.locations) && p.locations.length > 0
      ? p.locations
      : p.floorId || p.roomId
        ? [
            {
              floorId: p.floorId,
              floorName: p.floorName,
              roomId: p.roomId,
              roomName: p.roomName,
              assignedQuantity: totalQuantity,
              priority: p.priority,
            },
          ]
        : [];

  if (src.length === 0) return null;

  const merged = new Map();

  src.forEach((l) => {
    const qty = num(l.assignedQuantity, 0);
    if (qty <= 0) return;

    const valid = Boolean(l.floorId && l.roomId);
    const floor = valid ? floors.find((f) => f.floorId === l.floorId) : null;
    const room = floor?.rooms?.find((r) => r.roomId === l.roomId);

    const loc = {
      ...(l.shareId ? { shareId: l.shareId } : {}),
      floorId: valid ? l.floorId : null,
      floorName: valid ? l.floorName || floor?.floorName || null : null,
      roomId: valid ? l.roomId : null,
      roomName: valid ? l.roomName || room?.roomName || null : null,
      areaId: l.areaId || null,
      areaName: l.areaName || null,
      assignedQuantity: qty,
      priority: num(l.priority ?? p.priority, 0),
    };

    const k = loc.shareId || locKey(loc);
    const existing = merged.get(k);
    if (existing) {
      existing.assignedQuantity += qty;
      existing.priority = Math.min(existing.priority, loc.priority);
    } else {
      merged.set(k, loc);
    }
  });

  const locations = [...merged.values()];
  const assigned = locations.reduce((s, l) => s + l.assignedQuantity, 0);

  if (assigned > totalQuantity) {
    throw new Error(
      `Quantity overflow for product ${p.name || p.productId}. Total assigned (${assigned}) > available (${totalQuantity})`,
    );
  }

  if (assigned < totalQuantity) {
    const remainder = totalQuantity - assigned;
    const un = locations.find((l) => locKey(l) === '::');
    if (un) {
      un.assignedQuantity += remainder;
    } else {
      locations.push({
        floorId: null,
        floorName: null,
        roomId: null,
        roomName: null,
        areaId: null,
        areaName: null,
        assignedQuantity: remainder,
        priority: num(p.priority, 0),
      });
    }
  }

  return locations;
}

// Flat fields kept for old readers: the first concrete floor+room share.
function flatFromLocations(locations) {
  const first = (locations || []).find((l) => l.floorId && l.roomId);
  return {
    floorId: first?.floorId || null,
    floorName: first?.floorName || null,
    roomId: first?.roomId || null,
    roomName: first?.roomName || null,
  };
}

// Re-rank every section 0..n. Ties keep their incoming array order.
// Idempotent, so a clean payload comes back unchanged.
function rankPerSection(products) {
  const buckets = {};
  products.forEach((p, order) =>
    (p.locations || []).forEach((l) => (buckets[locKey(l)] ||= []).push({ l, order })),
  );
  Object.values(buckets).forEach((arr) => {
    arr.sort((a, b) => a.l.priority - b.l.priority || a.order - b.order);
    arr.forEach(({ l }, i) => {
      l.priority = i;
    });
  });
  products.forEach((p) => {
    if (p.locations?.length === 1) p.priority = p.locations[0].priority;
  });
  return products;
}
// Safe meta value extractor (reuse from your cart code)
const getMetaValue = (meta, uuid) => {
  if (!meta || !uuid) return null;

  let parsed = meta;
  if (typeof meta === 'string') {
    try {
      parsed = JSON.parse(meta);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object') return null;

  return parsed[uuid] ?? null;
};
// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function generateGroupId() {
  return 'grp-' + uuidv4().slice(0, 8);
}

function generateFloorId() {
  return 'fl_' + uuidv4().slice(0, 8);
}

function generateRoomId(floorId = '') {
  return (floorId ? floorId + '_' : 'rm_') + uuidv4().slice(0, 8);
}

function buildFloorsFromProducts(products) {
  const floorMap = new Map();

  products.forEach((item) => {
    const locationList = Array.isArray(item.locations)
      ? item.locations
      : item.floorId
        ? [{ floorId: item.floorId, floorName: item.floorName }]
        : [];

    locationList.forEach((loc) => {
      if (!loc.floorId) return;

      if (!floorMap.has(loc.floorId)) {
        floorMap.set(loc.floorId, {
          floorId: loc.floorId,
          floorName: loc.floorName || `Floor ${floorMap.size + 1}`,
          sortOrder: floorMap.size,
          rooms: [],
        });
      }

      const floor = floorMap.get(loc.floorId);
      if (loc.roomId && !floor.rooms.some((r) => r.roomId === loc.roomId)) {
        floor.rooms.push({
          roomId: loc.roomId,
          roomName: loc.roomName || 'Unnamed Room',
          areas: [],
          sortOrder: floor.rooms.length,
        });
      }
    });
  });

  return Array.from(floorMap.values());
}
// Add this helper function at the top
const extractFirstImageUrl = (imagesField) => {
  if (!imagesField) return null;

  try {
    // Case 1: Already an array
    if (Array.isArray(imagesField)) {
      return imagesField[0] || null;
    }

    // Case 2: String that might be JSON
    if (typeof imagesField === 'string') {
      const trimmed = imagesField.trim();

      // If it looks like a direct URL (not starting with [ or {)
      if (trimmed.startsWith('http')) {
        return trimmed;
      }

      // Try parsing as JSON
      const parsed = JSON.parse(trimmed);

      if (Array.isArray(parsed)) {
        return parsed[0] || null;
      }

      if (typeof parsed === 'string' && parsed.startsWith('http')) {
        return parsed;
      }
    }

    return null;
  } catch (err) {
    // Last resort: if it's a plain URL string with quotes or garbage
    const str = String(imagesField).trim();
    if (str.startsWith('http')) {
      return str.replace(/^["']|["']$/g, ''); // remove wrapping quotes
    }

    return null;
  }
};
function calculateTotals(
  items = [],
  extraDiscount = 0,
  extraDiscountType = 'percent',
  shippingAmount = 0,
  gst = 0,
  adjustments = {},
) {
  // One set of maths for screens, saved totals and the PDF (lib/quotationMath).
  // GST is charged on the taxable value; rounding to the rupee happens last.
  const t = quotationTotals({
    miscellaneousCharges: adjustments.miscellaneousCharges,
    miscellaneousChargeItems: adjustments.miscellaneousChargeItems,
    additionalDiscount: adjustments.additionalDiscount,
    flatPrice: adjustments.flatPrice,
    items,
    extraDiscount,
    extraDiscountType,
    shipping: shippingAmount,
    gstRate: gst,
    ...pricingFromRecord(adjustments),
  });
  return {
    subTotal: t.mrpValue,
    totalItemDiscount: t.lineDiscount,
    taxableAmount: t.goodsValue,
    extraDiscountAmount: t.extraDiscountAmount,
    shippingAmount: t.freight,
    amountBeforeGst: t.taxableValue,
    taxableValue: t.taxableValue,
    gstAmount: t.gstAmount,
    beforeRound: t.beforeRound,
    roundOff: t.roundOff,
    finalAmount: t.grandTotal,

    optionalItems: t.optionalLines,
    optionalTotal: t.optionalTotal,
    optionalItemsCount: t.optionalLines.length,
  };
}
async function generateQuotationNumber(t) {
  const today = moment();
  const prefixDate = today.format('DDMMYY');
  const fullPrefix = `QUO${prefixDate}`;
  const todayStart = today.startOf('day').toDate();
  const todayEnd = today.endOf('day').toDate();

  let attempt = 0;
  const MAX_ATTEMPTS = 15;

  while (attempt < MAX_ATTEMPTS) {
    attempt++;

    const last = await Quotation.findOne({
      where: {
        reference_number: { [Op.like]: `${fullPrefix}%` },
        createdAt: { [Op.between]: [todayStart, todayEnd] },
      },
      attributes: ['reference_number'],
      order: [['reference_number', 'DESC']],
      limit: 1,
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    let nextSeq = 101;
    if (last) {
      const seqStr = last.reference_number.slice(fullPrefix.length);
      const parsed = parseInt(seqStr, 10);
      if (!isNaN(parsed) && parsed >= 100) {
        nextSeq = parsed + 1;
      }
    }

    const candidate = `${fullPrefix}${nextSeq}`;
    const exists = await Quotation.findOne({
      where: { reference_number: candidate },
      transaction: t,
    });

    if (!exists) return candidate;
  }

  throw new Error(`Could not generate unique quotation number after ${MAX_ATTEMPTS} attempts`);
}

// ─────────────────────────────────────────────
// CREATE QUOTATION
// ─────────────────────────────────────────────
exports.createQuotation = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    let {
      products: incomingProducts,
      floors: incomingFloors = [],
      extraDiscount = 0,
      extraDiscountType = 'percent',
      miscellaneousChargeItems = null,
      miscellaneousCharges = 0,
      additionalDiscount = 0,
      flatPrice = null,
      shippingAmount = 0,
      gst: incomingGst,
      gstInclusive,
      discountMode,
      gstBasis,
      customerId,
      dealId,
      quotation_date,
      due_date,
      document_title = 'Quotation',
      shipTo,
      signature_name = '',
      signature_image = '',
      ...rest
    } = req.body;
    const gst = resolveGstRate(incomingGst, await getSetting('quotation'));

    // Parse products if sent as string (common with FormData)
    if (typeof incomingProducts === 'string') {
      try {
        incomingProducts = JSON.parse(incomingProducts);
      } catch {
        return res.status(400).json({ error: 'Invalid products JSON format' });
      }
    }

    if (!Array.isArray(incomingProducts) || incomingProducts.length === 0) {
      return res.status(400).json({ error: 'At least one product is required' });
    }
    // Normalize due_date
    if (!due_date || due_date === '' || due_date === 'null') {
      due_date = null;
    }
    if (!customerId) {
      return res.status(400).json({ error: 'Customer ID is required' });
    }

    // ─── Fetch product master data ───
    const productIds = [
      ...new Set(incomingProducts.map((p) => p.productId || p.id).filter(Boolean)),
    ];

    const productMap = {};
    if (productIds.length > 0) {
      const dbProducts = await Product.findAll({
        where: { productId: productIds },
        attributes: ['productId', 'name', 'images', 'product_code', 'meta', 'tax', 'discountType'],
        transaction: t,
      });

      dbProducts.forEach((p) => {
        const imageUrl = extractFirstImageUrl(p.images);

        productMap[p.productId] = {
          name: p.name?.trim() || 'Unnamed Product',
          imageUrl, // Much more reliable now
          productCode: p.product_code || null,
          companyCode: getMetaValue(p.meta, META_SLUGS.companyCode), // optional improvement
          tax: p.tax || 0,
          discountType: p.discountType || 'percent',
        };
      });
    }

    // ─── Enrich incoming products with location validation ───

    const enrichedProducts = incomingProducts.map((p, index) => {
      const id = p.productId || p.id;
      const db = productMap[id] || {};

      const price = Number(p.price || 0);
      const quantity = Number(p.quantity) || 1;
      const discount = Number(p.discount || 0);
      const discountType = p.discountType || db.discountType || 'percent';

      const isOption =
        Boolean(p.isOption) ||
        Boolean(p.isOptionFor) ||
        Boolean(p.optionType && p.optionType !== 'main');

      const optionType = p.optionType || null;
      const parentProductId = p.parentProductId || p.isOptionFor || null;

      const locations = normalizeLocations(p, quantity, incomingFloors);

      return {
        productId: id,
        name: p.name || db.name || 'Unknown Product',
        imageUrl: p.imageUrl || db.imageUrl || null,
        companyCode: p.companyCode || db.companyCode || null,
        productCode: p.productCode || db.productCode || null,

        quantity,
        price: Number(price.toFixed(2)),
        discount: Number(discount.toFixed(2)),
        additionalDiscount: Number(p.additionalDiscount) || 0,
        flatPrice: p.flatPrice == null || p.flatPrice === '' ? null : Number(p.flatPrice),
        discountType,
        total: lineAmounts({ ...p, price, quantity }).net,
        tax: Number(p.tax || 0),

        priority: Number(p.priority ?? index),

        isOption,
        optionType,
        isOptionFor: isOption ? parentProductId : null,
        parentProductId,
        groupId: p.groupId || (isOption ? null : generateGroupId()),

        locations,
        ...flatFromLocations(locations),
      };
    });

    rankPerSection(enrichedProducts);
    // ─── Determine floors ───
    const floors =
      Array.isArray(incomingFloors) && incomingFloors.length > 0
        ? incomingFloors
        : buildFloorsFromProducts(enrichedProducts);

    // ─── Calculate totals ───
    const totals = calculateTotals(
      enrichedProducts,
      Number(extraDiscount),
      extraDiscountType,
      Number(shippingAmount),
      Number(gst),
      {
        miscellaneousChargeItems,
        miscellaneousCharges,
        additionalDiscount,
        flatPrice,
        discountMode,
        gstBasis,
        gstInclusive,
      },
    );
    // ─── Generate unique reference number ───
    const reference_number = await generateQuotationNumber(t);

    // ─── Create PostgreSQL quotation ───
    const quotation = await Quotation.create(
      {
        customerId,
        reference_number,
        document_title,
        quotation_date: quotation_date || new Date().toISOString().split('T')[0],
        due_date,
        products: enrichedProducts,
        floors,
        // Add these new fields
        optionalTotal: totals.optionalTotal,
        optionalItemsCount: totals.optionalItemsCount,
        totalFloors: floors.length,
        extraDiscount: Number(extraDiscount) || 0,
        extraDiscountType: extraDiscountType || 'percent',
        discountAmount: totals.extraDiscountAmount,
        miscellaneousChargeItems: normalizeCharges(
          miscellaneousChargeItems ?? miscellaneousCharges,
        ),
        miscellaneousCharges: normalizeCharges(
          miscellaneousChargeItems ?? miscellaneousCharges,
        ).reduce((sum, row) => sum + row.amount, 0),
        additionalDiscount: Number(additionalDiscount) || 0,
        flatPrice: flatPrice == null || flatPrice === '' ? null : Number(flatPrice),
        shippingAmount: Number(shippingAmount) || 0,
        ...pricingFromRecord({ discountMode, gstBasis, gstInclusive }),
        gst: Number(gst) || 0,
        gstAmount: totals.gstAmount,
        roundOff: totals.roundOff,
        finalAmount: totals.finalAmount,
        shipTo: shipTo || null,
        signature_name,
        signature_image,
        createdBy: req.user?.userId,
        ...rest,
        quotationType: await resolveQuotationType({}, enrichedProducts, Product, t),
      },
      { transaction: t },
    );

    if (dealId) {
      if (!(await require('../../middleware/permission').can(req.user, 'crm', 'edit')))
        throw Object.assign(new Error('Deal edit permission is required'), { status: 403 });
      await require('../crm/deal-documents').attachDocument(dealId, 'quotation', quotation.quotationId, t);
    }
    if (floors.length) await saveSiteLayout(quotation, t);
    // ─── Create MongoDB line items (NO session) ───
    await QuotationItem.create({
      quotationId: quotation.quotationId,
      items: enrichedProducts,
    });

    // ─── All good ───
    await t.commit();
    await logActivity({
      userId: req.user?.userId,
      contextTag: 'SALES',
      subContext: 'QUOTATION',
      action: 'CREATE_QUOTATION',
      entityId: quotation.quotationId,
      entityName: quotation.reference_number,
      description: `Quotation ${quotation.reference_number} created for customer ${customerId}`,

      metadata: {
        referenceNumber: quotation.reference_number,
        customerId,

        productCount: enrichedProducts.length,
        floorCount: floors.length,

        financials: {
          totalAmount: totals.finalAmount,
          ...pricingFromRecord({ discountMode, gstBasis, gstInclusive }),
          gst: Number(gst) || 0,
          gstAmount: totals.gstAmount,
          discount: Number(extraDiscount) || 0,
          discountType: extraDiscountType,
          shipping: Number(shippingAmount) || 0,
        },

        structure: {
          hasLocations: enrichedProducts.some((p) => p.locations?.length),
          hasOptions: enrichedProducts.some((p) => p.isOptionFor),
        },

        createdBy: req.user?.userId || null,
      },
    });
    return res.status(201).json({
      message: 'Quotation created successfully',
      quotation: {
        ...quotation.toJSON(),
        finalAmount: totals.finalAmount,
      },
      calculated: totals,
    });
  } catch (error) {
    await t.rollback().catch(() => {});
    if (error.status) return res.status(error.status).json({ message: error.message });

    return res.status(500).json({
      error: 'Failed to create quotation',
      message: error.message,
      // stack: error.stack // uncomment only in development
    });
  }
};
// ─────────────────────────────────────────────
// UPDATE QUOTATION
// ─────────────────────────────────────────────
exports.updateQuotation = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const { id } = req.params;

    let {
      products: incomingProducts,
      floors: incomingFloors = [],
      followupDates = [],
      extraDiscount = 0,
      extraDiscountType = 'percent',
      miscellaneousChargeItems = null,
      miscellaneousCharges = 0,
      additionalDiscount = 0,
      flatPrice = null,
      shippingAmount = 0,
      gst: incomingGst,
      gstInclusive,
      discountMode,
      gstBasis,
      ...quotationData
    } = req.body;
    const gst = resolveGstRate(incomingGst, await getSetting('quotation'));

    if (!id) {
      await t.rollback();
      return res.status(400).json({ message: 'Quotation ID is required' });
    }

    const currentQuotation = await Quotation.findOne({
      where: { quotationId: id },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!currentQuotation) {
      await t.rollback();
      return res.status(404).json({ message: 'Quotation not found' });
    }
    await require('../crm/deal-documents').validateQuotationCustomer(
      id, currentQuotation.customerId, quotationData.customerId, t,
    );

    const resolvedPricing = pricingFromRecord({
      discountMode: discountMode === undefined ? currentQuotation.discountMode : discountMode,
      gstBasis:
        gstBasis === undefined && gstInclusive === undefined ? currentQuotation.gstBasis : gstBasis,
      gstInclusive,
    });
    // ─── Versioning (outside transaction) ───
    let newVersionNumber = 1;
    try {
      const latest = await QuotationVersion.findOne({ quotationId: id })
        .sort({ version: -1 })
        .lean();

      if (latest) newVersionNumber = latest.version + 1;

      const currentMongoItems = await QuotationItem.findOne({
        quotationId: id,
      }).lean();

      const rawQuotation = await Quotation.findOne({
        where: { quotationId: id },
        attributes: [
          'quotationId',
          'reference_number',
          'customerId',
          'shipTo',
          'quotationType',
          'products',
          'floors',
          'totalFloors',
          'extraDiscount',
          'extraDiscountType',
          'discountAmount',
          'miscellaneousChargeItems',
          'miscellaneousCharges',
          'additionalDiscount',
          'flatPrice',
          'shippingAmount',
          'gst',
          'gstInclusive',
          'discountMode',
          'gstBasis',
          'gstAmount',
          'roundOff',
          'finalAmount',
          'followupDates',
          'createdAt',
          'updatedAt',
        ],
        raw: true,
        transaction: t,
      });

      const safeData = {
        ...rawQuotation,
        createdAt: rawQuotation.createdAt?.toISOString() ?? null,
        updatedAt: rawQuotation.updatedAt?.toISOString() ?? null,
      };

      await QuotationVersion.create({
        quotationId: id,
        version: newVersionNumber,
        quotationData: safeData,
        quotationItems: currentMongoItems?.items || [],
        floors: safeData.floors || [],
        totalFloors: safeData.totalFloors || 0,
        updatedBy: req.user?.userId,
        updatedAt: new Date(),
      });
    } catch (err) {
      console.error('Versioning failed:', err);
      // non-fatal
    }

    if (!Array.isArray(incomingProducts) || incomingProducts.length === 0) {
      await t.rollback();
      return res.status(400).json({ error: 'At least one product is required' });
    }

    // Fetch product master data (same as create)
    const productIds = [
      ...new Set(incomingProducts.map((p) => p.productId || p.id).filter(Boolean)),
    ];

    const productMap = {};
    if (productIds.length > 0) {
      const dbProducts = await Product.findAll({
        where: { productId: productIds },
        attributes: ['productId', 'name', 'images', 'product_code', 'meta', 'tax', 'discountType'],
        transaction: t,
      });

      dbProducts.forEach((p) => {
        let imageUrl = null;
        if (p.images) {
          try {
            const imgs = Array.isArray(p.images) ? p.images : JSON.parse(p.images);
            imageUrl = imgs?.[0] ?? null;
          } catch {}
        }
        productMap[p.productId] = {
          name: p.name?.trim() || 'Unnamed Product',
          imageUrl,
          productCode: p.product_code || null,
          companyCode: getMetaValue(p.meta, META_SLUGS.companyCode),
          tax: p.tax || 0,
          discountType: p.discountType || 'percent',
        };
      });
    }

    // Enrich products
    // ─── Enrich incoming products with location validation ───
    // ─── Enrich incoming products with location validation ───
    const enrichedProducts = incomingProducts.map((p) => {
      const id = p.productId || p.id;
      const db = productMap[id] || {};

      const price = Number(p.price || 0);
      const totalQuantity = Number(p.quantity) || 1;
      const discount = Number(p.discount || 0);
      const discountType = p.discountType || db.discountType || 'percent';

      const locations = normalizeLocations(p, totalQuantity, incomingFloors);

      const isOption = !!p.isOptionFor;

      return {
        productId: id,
        name: p.name || db.name || 'Unknown Product',

        imageUrl: p.imageUrl || db.imageUrl || null,
        companyCode: p.companyCode || db.companyCode || null,
        productCode: p.productCode || db.productCode || null,

        quantity: totalQuantity,
        price: Number(price.toFixed(2)),
        discount: Number(discount.toFixed(2)),
        additionalDiscount: Number(p.additionalDiscount) || 0,
        flatPrice: p.flatPrice == null || p.flatPrice === '' ? null : Number(p.flatPrice),
        discountType,
        tax: 0,
        priority: Number(p.priority ?? db.priority ?? 0),
        total: lineAmounts({ ...p, price, quantity: totalQuantity }).net,

        isOptionFor: isOption ? p.isOptionFor : null,
        optionType: p.optionType || null,
        groupId: p.groupId || (isOption ? null : generateGroupId()),

        locations,
        ...flatFromLocations(locations),
      };
    });

    rankPerSection(enrichedProducts);
    // Floors: prefer incoming → fallback to derived
    let floors =
      Array.isArray(incomingFloors) && incomingFloors.length > 0
        ? incomingFloors
        : buildFloorsFromProducts(enrichedProducts);

    const totals = calculateTotals(
      enrichedProducts,
      Number(extraDiscount),
      extraDiscountType,
      Number(shippingAmount),
      Number(gst),
      {
        miscellaneousChargeItems,
        miscellaneousCharges,
        additionalDiscount,
        flatPrice,
        ...resolvedPricing,
      },
    );

    await Quotation.update(
      {
        ...quotationData,
        quotationType: await resolveQuotationType({}, enrichedProducts, Product, t),
        products: enrichedProducts,
        floors,
        totalFloors: floors.length,
        extraDiscount: Number(extraDiscount) || 0,
        extraDiscountType: extraDiscountType || 'percent',
        discountAmount: totals.extraDiscountAmount,
        miscellaneousChargeItems: normalizeCharges(
          miscellaneousChargeItems ?? miscellaneousCharges,
        ),
        miscellaneousCharges: normalizeCharges(
          miscellaneousChargeItems ?? miscellaneousCharges,
        ).reduce((sum, row) => sum + row.amount, 0),
        additionalDiscount: Number(additionalDiscount) || 0,
        flatPrice: flatPrice == null || flatPrice === '' ? null : Number(flatPrice),
        shippingAmount: Number(shippingAmount) || 0,
        ...resolvedPricing,
        gst: Number(gst) || 0,
        gstAmount: totals.gstAmount,
        roundOff: totals.roundOff,
        finalAmount: totals.finalAmount,
        followupDates: followupDates.length > 0 ? followupDates : null,
      },
      { where: { quotationId: id }, transaction: t },
    );
    if (floors.length || layoutFloors(currentQuotation.floors).length) {
      await saveSiteLayout(
        {
          quotationId: id,
          floors,
          customerId: quotationData.customerId ?? currentQuotation.customerId,
          shipTo:
            quotationData.shipTo === undefined ? currentQuotation.shipTo : quotationData.shipTo,
          reference_number: quotationData.reference_number ?? currentQuotation.reference_number,
        },
        t,
      );
    }

    // Sync MongoDB items
    try {
      if (enrichedProducts.length > 0) {
        await QuotationItem.updateOne(
          { quotationId: id },
          { $set: { items: enrichedProducts } },
          { upsert: true },
        );
      } else {
        await QuotationItem.deleteOne({ quotationId: id });
      }
    } catch (mongoErr) {
      console.error('MongoDB sync failed:', mongoErr);
    }

    await t.commit();
    await logActivity({
      userId: req.user?.userId,
      contextTag: 'SALES',
      subContext: 'QUOTATION',
      action: 'UPDATE_QUOTATION',
      entityId: currentQuotation.quotationId,
      entityName: currentQuotation.reference_number || id,
      description: `Quotation ${id} updated (version ${newVersionNumber})`,

      oldValues: {
        finalAmount: currentQuotation.finalAmount,
        extraDiscount: currentQuotation.extraDiscount,
        gst: currentQuotation.gst,
        shippingAmount: currentQuotation.shippingAmount,
      },

      newValues: {
        finalAmount: totals.finalAmount,
        extraDiscount,
        gst,
        shippingAmount,
      },

      metadata: {
        quotationId: id,
        version: newVersionNumber,

        productCount: enrichedProducts.length,
        floorCount: floors.length,

        versionCreated: true,

        financialImpact: {
          gstAmount: totals.gstAmount,
          discountAmount: totals.extraDiscountAmount,
          roundOff: totals.roundOff,
          finalAmount: totals.finalAmount,
        },

        mongoSynced: true,

        productStructureChanged: true,
        locationBasedQuotation: enrichedProducts.some((p) => p.locations),
      },

      req,
    });
    await pipeline.reopenIfExtended(id).catch(() => {});
    return res.status(200).json({
      message: 'Quotation updated successfully',
      version: newVersionNumber,
      finalAmount: totals.finalAmount,
      calculated: totals,
    });
  } catch (error) {
    await t.rollback().catch(() => {});
    if (error.status === 400) return res.status(400).json({ message: error.message });
    return res.status(500).json({
      error: 'Failed to update quotation',
      details: error.message,
    });
  }
};

// EXPORT TO EXCEL – now grouped by floor → room
exports.exportQuotation = async (req, res) => {
  try {
    const { id, version } = req.params;

    let quotation,
      quotationItems = [],
      floors = [];

    if (version) {
      const versionData = await QuotationVersion.findOne({
        quotationId: id,
        version: Number(version),
      });
      if (!versionData) return res.status(404).json({ message: 'Version not found' });
      quotation = versionData.quotationData;
      quotationItems = versionData.quotationItems || [];
      floors = versionData.floors || quotation.floors || [];
    } else {
      quotation = await Quotation.findByPk(id);
      if (!quotation) return res.status(404).json({ message: 'Quotation not found' });
      const itemsDoc = await QuotationItem.findOne({ quotationId: id });
      quotationItems = itemsDoc ? itemsDoc.items : [];
      floors = quotation.floors || [];
    }

    // Same totals as the screens and the PDF
    const {
      subTotal,
      totalItemDiscount,
      extraDiscountAmount,
      gstAmount,
      finalAmount: finalTotal,
    } = calculateTotals(
      quotationItems,
      quotation.extraDiscount || 0,
      quotation.extraDiscountType || 'percent',
      quotation.shippingAmount || 0,
      quotation.gst || 0,
      quotation,
    );
    const totalTax = 0;

    // ─────────────────────────────────────────────
    // Build grouped sheet data
    // ─────────────────────────────────────────────
    const sheetData = [
      ['Estimate / Quotation', '', '', '', 'GROHE / AMERICAN STANDARD'],
      [''],
      [
        'M/s',
        quotation.companyName ||
          quotation.customer?.name ||
          quotation.customerId ||
          'CUSTOMER NAME',
        '',
        'Date',
        quotation.quotation_date
          ? new Date(quotation.quotation_date).toLocaleDateString('en-IN')
          : new Date().toLocaleDateString('en-IN'),
      ],
      ['Address', quotation.shipTo || '—', '', 'Quotation No', quotation.reference_number || '—'],
      [''],
    ];

    // Group items by floor → room
    const groupedItems = {};

    quotationItems.forEach((item) => {
      const floorId = item.floorId || 'no-floor';
      const floorName =
        item.floorName ||
        floors.find((f) => f.floorId === floorId)?.floorName ||
        'Unassigned Floor';
      const roomId = item.roomId || 'no-room';
      const roomName = item.roomName || 'Unassigned Room';

      const floorKey = `${floorId}|${floorName}`;
      if (!groupedItems[floorKey]) groupedItems[floorKey] = {};

      const roomKey = `${roomId}|${roomName}`;
      if (!groupedItems[floorKey][roomKey]) groupedItems[floorKey][roomKey] = [];

      groupedItems[floorKey][roomKey].push(item);
    });

    // Sort floors by sortOrder (if available) or by appearance
    const sortedFloorKeys = Object.keys(groupedItems).sort((a, b) => {
      const fa = floors.find((f) => f.floorId === a.split('|')[0]);
      const fb = floors.find((f) => f.floorId === b.split('|')[0]);
      return (fa?.sortOrder ?? 999) - (fb?.sortOrder ?? 999);
    });

    let rowIndex = 1;

    for (const floorKey of sortedFloorKeys) {
      const [floorId, floorName] = floorKey.split('|');

      // Floor header
      sheetData.push([`Floor: ${floorName}`, '', '', '', '', '', '', '', '']);
      rowIndex++;

      const rooms = groupedItems[floorKey];
      const sortedRoomKeys = Object.keys(rooms); // can sort by name or id if needed

      for (const roomKey of sortedRoomKeys) {
        const [roomId, roomName] = roomKey.split('|');

        // Room header
        sheetData.push([`  Room: ${roomName}`, '', '', '', '', '', '', '', '']);
        rowIndex++;

        // Items header
        sheetData.push([
          'S.No',
          'Product Image',
          'Product Name',
          'Product Code',
          'MRP',
          'Discount',
          'Rate',
          'Qty',
          'Total',
        ]);

        const roomItems = rooms[roomKey].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
        roomItems.forEach((p, idx) => {
          const discountDisplay = p.discount
            ? p.discountType === 'percent'
              ? `${Number(p.discount).toFixed(1)}%`
              : `₹${Number(p.discount).toFixed(2)}`
            : '—';

          sheetData.push([
            rowIndex++,
            p.imageUrl || 'N/A',
            p.name || '—',
            p.productCode || p.product_code || '—',
            Number(p.price || 0).toFixed(2),
            discountDisplay,
            lineAmounts(p).rate.toFixed(2),
            Number(p.quantity || 1),
            lineAmounts(p).net.toFixed(2),
          ]);
        });

        sheetData.push(['']); // empty line between rooms
      }

      sheetData.push(['']); // empty line between floors
    }

    // Summary section
    sheetData.push(['', '', '', '', '', '', 'Summary', '', '']);
    sheetData.push(['', '', '', '', '', '', 'Subtotal', '', subTotal.toFixed(2)]);
    sheetData.push(['', '', '', '', '', '', 'Item Discount', '', totalItemDiscount.toFixed(2)]);

    if (extraDiscountAmount > 0) {
      sheetData.push([
        '',
        '',
        '',
        '',
        '',
        '',
        `Extra Discount ${quotation.extraDiscountType === 'percent' ? `(${quotation.extraDiscount}%)` : ''}`,
        '',
        extraDiscountAmount.toFixed(2),
      ]);
    }

    sheetData.push(['', '', '', '', '', '', 'Tax (if any)', '', totalTax.toFixed(2)]);
    sheetData.push([
      '',
      '',
      '',
      '',
      '',
      '',
      'Shipping Charges',
      '',
      (quotation.shippingAmount || 0).toFixed(2),
    ]);
    for (const row of normalizeCharges(
      quotation.miscellaneousChargeItems ?? quotation.miscellaneousCharges,
    )) {
      sheetData.push(['', '', '', '', '', '', row.name, '', row.amount.toFixed(2)]);
    }
    for (const [key, label] of [
      ['additionalDiscount', 'Additional discount'],
      ['flatPrice', 'Flat goods price (override)'],
    ]) {
      if (quotation[key] != null && (key === 'flatPrice' || Number(quotation[key])))
        sheetData.push(['', '', '', '', '', '', label, '', Number(quotation[key]).toFixed(2)]);
    }
    sheetData.push(['', '', '', '', '', '', 'GST', '', gstAmount.toFixed(2)]);
    sheetData.push(['', '', '', '', '', '', 'Round Off', '', (quotation.roundOff || 0).toFixed(2)]);
    sheetData.push(['', '', '', '', '', '', 'GRAND TOTAL', '', finalTotal.toFixed(2)]);

    // Create workbook
    const XLSX = require('xlsx'); // make sure it's imported at top if not already
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.aoa_to_sheet(sheetData);

    // Column widths
    worksheet['!cols'] = [
      { wch: 6 }, // S.No
      { wch: 25 }, // Image
      { wch: 35 }, // Name
      { wch: 15 }, // Code
      { wch: 12 }, // MRP
      { wch: 12 }, // Discount
      { wch: 12 }, // Rate
      { wch: 8 }, // Qty
      { wch: 14 }, // Total
    ];

    XLSX.utils.book_append_sheet(workbook, worksheet, 'Quotation');

    const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });
    const exportCustomer =
      quotation.customer ||
      (quotation.customerId ? await Customer.findByPk(quotation.customerId) : null);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${await documentExportFilename({ customerName: exportCustomer?.displayName || exportCustomer?.name || exportCustomer?.companyName, documentNumber: quotation.reference_number || id, date: quotation.quotation_date || quotation.createdAt, extension: 'xlsx' })}"`,
    );
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ message: 'Failed to export quotation', error: error.message });
  }
};

// CLONE QUOTATION – Works like createQuotation (MySQL)
exports.cloneQuotation = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const { id } = req.params;

    // Fetch original quotation
    const original = await Quotation.findByPk(id, {
      transaction: t,
    });

    if (!original) {
      await t.rollback();
      return res.status(404).json({ message: 'Quotation not found' });
    }

    const originalItemsDoc = await QuotationItem.findOne({ quotationId: id });
    let originalProducts =
      Array.isArray(original.products) && original.products.length > 0
        ? original.products
        : originalItemsDoc?.items || [];
    if (!Array.isArray(originalProducts) || originalProducts.length === 0) {
      await t.rollback();
      return res.status(400).json({ message: 'No products found in original quotation' });
    }

    // Parse if stored as string (safety for MySQL)
    if (typeof originalProducts === 'string') {
      try {
        originalProducts = JSON.parse(originalProducts);
      } catch (e) {
        await t.rollback();
        return res.status(400).json({ error: 'Invalid products data in original quotation' });
      }
    }

    // ─── Fetch latest product master data ───
    const productIds = [
      ...new Set(originalProducts.map((p) => p.productId || p.id).filter(Boolean)),
    ];

    const productMap = {};
    if (productIds.length > 0) {
      const dbProducts = await Product.findAll({
        where: { productId: productIds },
        attributes: ['productId', 'name', 'images', 'product_code', 'meta', 'tax', 'discountType'],
        transaction: t,
      });

      dbProducts.forEach((p) => {
        const imageUrl = extractFirstImageUrl(p.images);

        productMap[p.productId] = {
          name: p.name?.trim() || 'Unnamed Product',
          imageUrl,
          productCode: p.product_code || null,
          companyCode: getMetaValue(p.meta, META_SLUGS.companyCode),
          tax: p.tax || 0,
          discountType: p.discountType || 'percent',
        };
      });
    }

    // ─── Enrich products (same logic as createQuotation) ───
    const originalFloors = Array.isArray(original.floors) ? original.floors : [];

    const enrichedProducts = originalProducts.map((p) => {
      const id = p.productId || p.id;
      const db = productMap[id] || {};

      const price = Number(p.price || 0);
      const totalQuantity = Number(p.quantity) || 1;
      const discount = Number(p.discount || 0);
      const discountType = p.discountType || db.discountType || 'percent';

      const locations = normalizeLocations(p, totalQuantity, originalFloors);

      const isOption = Boolean(p.isOption) || Boolean(p.isOptionFor);

      return {
        productId: id,
        name: p.name || db.name || 'Unknown Product',
        imageUrl: p.imageUrl || db.imageUrl || null,
        companyCode: p.companyCode || db.companyCode || null,
        productCode: p.productCode || db.productCode || null,

        quantity: totalQuantity,
        price: Number(price.toFixed(2)),
        discount: Number(discount.toFixed(2)),
        additionalDiscount: Number(p.additionalDiscount) || 0,
        flatPrice: p.flatPrice == null || p.flatPrice === '' ? null : Number(p.flatPrice),
        discountType,
        tax: 0,
        priority: Number(p.priority ?? 0),
        total: lineAmounts({ ...p, price, quantity: totalQuantity }).net,

        isOptionFor: isOption ? p.isOptionFor || p.parentProductId : null,
        optionType: p.optionType || null,
        groupId: p.groupId || (isOption ? null : generateGroupId()),

        locations,
        ...flatFromLocations(locations),
      };
    });

    rankPerSection(enrichedProducts);
    // ─── Determine floors ───
    const originalFloorsForLayout = layoutFloors(original.floors);
    const floors = originalFloorsForLayout.length
      ? originalFloorsForLayout
      : buildFloorsFromProducts(enrichedProducts);

    // ─── Calculate fresh totals ───
    const totals = calculateTotals(
      enrichedProducts,
      Number(original.extraDiscount || 0),
      original.extraDiscountType || 'percent',
      Number(original.shippingAmount || 0),
      resolveGstRate(original.gst, await getSetting('quotation')),
      original,
    );

    // ─── Generate new reference number ───
    const reference_number = await generateQuotationNumber(t);

    const newId = uuidv4();

    // ─── Create new Quotation ───
    const cloned = await Quotation.create(
      {
        quotationId: newId,
        document_title: `${original.document_title} (Duplicate)`,
        quotation_date: new Date().toISOString().split('T')[0],
        due_date: original.due_date,
        reference_number,
        customerId: original.customerId,
        createdBy: req.user?.userId,
        shipTo: original.shipTo,

        products: enrichedProducts,
        floors,
        quotationType: await resolveQuotationType(original, enrichedProducts, Product, t),
        totalFloors: floors.length,

        extraDiscount: Number(original.extraDiscount) || 0,
        extraDiscountType: original.extraDiscountType || 'percent',
        discountAmount: totals.extraDiscountAmount,
        miscellaneousChargeItems: original.miscellaneousChargeItems,
        miscellaneousCharges: original.miscellaneousCharges,
        additionalDiscount: original.additionalDiscount,
        flatPrice: original.flatPrice,
        shippingAmount: Number(original.shippingAmount) || 0,
        ...pricingFromRecord(original),
        gst: resolveGstRate(original.gst, await getSetting('quotation')),
        gstAmount: totals.gstAmount,
        roundOff: totals.roundOff,
        finalAmount: totals.finalAmount,

        signature_name: original.signature_name || '',
        signature_image: original.signature_image || '',
        followupDates: original.followupDates || null,
      },
      { transaction: t },
    );

    if (floors.length) await saveSiteLayout(cloned, t);
    // ─── Create MongoDB Line Items ───
    await QuotationItem.create({
      quotationId: newId,
      items: enrichedProducts,
    });

    await t.commit();
    await logActivity({
      userId: req.user?.userId,
      contextTag: 'SALES',
      subContext: 'QUOTATION',
      action: 'CLONE_QUOTATION',
      entityId: cloned.quotationId,
      entityName: reference_number,
      description: `Quotation cloned from ${original.reference_number}`,

      metadata: {
        originalQuotationId: id,
        originalReferenceNumber: original.reference_number,
        newQuotationId: cloned.quotationId,
        newReferenceNumber: reference_number,

        customerId: original.customerId,

        finalAmount: totals.finalAmount,
        gstAmount: totals.gstAmount,
        discountAmount: totals.extraDiscountAmount,

        productCount: enrichedProducts.length,
        floorCount: floors.length,

        cloneType: 'FULL_DUPLICATE',
        includesPricingRecalculation: true,
      },

      req,
    });
    return res.status(201).json({
      message: 'Quotation cloned successfully',
      clonedQuotation: {
        ...cloned.toJSON(),
        finalAmount: totals.finalAmount,
      },
      calculated: totals,
    });
  } catch (error) {
    await t.rollback().catch(() => {});
    if (error.status === 400) return res.status(400).json({ message: error.message });

    return res.status(500).json({
      error: 'Failed to clone quotation',
      message: error.message,
    });
  }
};

// RESTORE VERSION – now restores floors & totalFloors
exports.restoreQuotationVersion = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id, version } = req.params;

    const versionData = await QuotationVersion.findOne({
      quotationId: id,
      version: Number(version),
    });
    if (!versionData) {
      await t.rollback();
      return res.status(404).json({ message: 'Version not found' });
    }

    const current = await Quotation.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!current) {
      await t.rollback();
      return res.status(404).json({ message: 'Quotation not found' });
    }
    const snapshot = versionData.quotationData;
    await require('../crm/deal-documents').validateQuotationCustomer(
      id, current.customerId, snapshot.customerId, t,
    );
    const floors = layoutFloors(snapshot.floors ?? versionData.floors);
    const items = quotationProducts(snapshot.products, versionData.quotationItems || []);
    await Quotation.update(
      {
        ...snapshot,
        quotationType: await resolveQuotationType(snapshot, items, Product, t),
        floors,
        totalFloors: floors.length,
      },
      { where: { quotationId: id }, transaction: t },
    );
    if (floors.length || layoutFloors(current.floors).length) {
      await saveSiteLayout(
        {
          quotationId: id,
          floors,
          customerId: snapshot.customerId ?? current.customerId,
          shipTo: snapshot.shipTo === undefined ? current.shipTo : snapshot.shipTo,
          reference_number: snapshot.reference_number ?? current.reference_number,
        },
        t,
      );
    }

    if (versionData.quotationItems?.length > 0) {
      await QuotationItem.updateOne(
        { quotationId: id },
        { $set: { items: versionData.quotationItems } },
        { upsert: true },
      );
    } else {
      await QuotationItem.deleteOne({ quotationId: id });
    }

    await t.commit();

    await sendNotification({
      userId: req.user.userId,
      title: 'Quotation Restored',
      message: `Quotation "${id}" restored to version ${version}.`,
    });

    res.status(200).json({ message: `Quotation restored to version ${version}` });
  } catch (error) {
    await t.rollback();
    if (error.status === 400) return res.status(400).json({ message: error.message });
    res.status(500).json({ error: 'Failed to restore quotation', details: error.message });
  }
};

// Get a single quotation by ID with items
exports.getQuotationById = async (req, res) => {
  try {
    const quotation = await Quotation.findByPk(req.params.id, {
      include: [
        {
          model: Customer,
          as: 'customer',
          attributes: ['customerId', 'name', 'companyName', 'mobileNumber'],
        },
      ],
    });
    if (!quotation) {
      return res.status(404).json({ message: 'Quotation not found' });
    }

    const mongoDoc = await QuotationItem.findOne({
      quotationId: req.params.id,
    });
    const items = mongoDoc?.items || [];

    // Group for frontend convenience
    const grouped = {};
    items.forEach((item) => {
      const gid = item.groupId || 'ungrouped';
      if (!grouped[gid]) grouped[gid] = { main: null, options: [] };
      if (!item.isOptionFor) {
        grouped[gid].main = item;
      } else {
        grouped[gid].options.push(item);
      }
    });

    const groupedItems = Object.values(grouped);

    const calculated = calculateTotals(
      items,
      quotation.extraDiscount,
      quotation.extraDiscountType,
      quotation.shippingAmount,
      quotation.gst,
      quotation,
    );

    const days = await pipeline.validityDays();
    const orders = await sequelize.query(
      'SELECT id, orderNo, status FROM orders WHERE quotationId = ? ORDER BY createdAt',
      { replacements: [quotation.quotationId], type: sequelize.QueryTypes.SELECT },
    );
    res.status(200).json({
      ...quotation.toJSON(),
      quotationType: await resolveQuotationType(
        quotation,
        quotationProducts(quotation.products, items),
        Product,
      ),
      validTill: pipeline.validTill(quotation, days),
      orders,
      items,
      groupedItems,
      calculated,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getCustomerSiteLayout = async (req, res) => {
  const { customerId, shipTo } = req.query;
  if (typeof customerId !== 'string' || !customerId || (shipTo && typeof shipTo !== 'string')) {
    return res.status(400).json({ message: 'Choose a customer and site' });
  }
  try {
    return res.json({ layout: await latestSiteLayout(customerId, shipTo) });
  } catch (error) {
    return res.status(500).json({ message: 'Could not load the saved site layout' });
  }
};

// Get all quotations with their items
exports.getAllQuotations = async (req, res) => {
  try {
    // =====================================
    // Pagination
    // =====================================
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 500; // Good for reports
    const offset = (page - 1) * limit;

    // =====================================
    // WHERE Conditions
    // =====================================
    const scope = await quotationListScope(req.query.quotationType);
    const where = scope ? { [Op.and]: [scope.where] } : {};

    const search = req.query.search?.trim();
    if (search) {
      const searchTerm = `%${search}%`;
      where[Op.or] = [
        { document_title: { [Op.like]: searchTerm } },
        { reference_number: { [Op.like]: searchTerm } },
        { '$customer.name$': { [Op.like]: searchTerm } },
        { '$customer.mobileNumber$': { [Op.like]: searchTerm } },
      ];
    }

    if (req.query.customerId) {
      where.customerId = req.query.customerId;
    }

    await pipeline.expireOverdue().catch(() => {});
    if (req.query.status) {
      const list = String(req.query.status)
        .toUpperCase()
        .split(',')
        .filter((s) => pipeline.STATUSES.includes(s));
      if (list.length) where.status = list.length === 1 ? list[0] : { [Op.in]: list };
    }
    if (req.query.followUpDue) {
      where.status = { [Op.in]: pipeline.OPEN };
      where.nextFollowUp = { [Op.lte]: new Date().toISOString().slice(0, 10) };
    }
    if (req.query.mine) {
      where.createdBy = req.user?.userId || null;
    }

    // Date range filter
    if (req.query.startDate || req.query.endDate) {
      where.quotation_date = {};
      if (req.query.startDate) {
        where.quotation_date[Op.gte] = req.query.startDate;
      }
      if (req.query.endDate) {
        where.quotation_date[Op.lte] = req.query.endDate;
      }
    }

    // =====================================
    // Main Query with Associations
    // =====================================
    const { count: totalQuotations, rows: quotations } = await Quotation.findAndCountAll({
      where,
      offset,
      limit,
      order: [['quotation_date', 'DESC']],
      subQuery: false,

      include: [
        {
          model: Customer,
          as: 'customer',
          attributes: ['customerId', 'name', 'companyName', 'mobileNumber'],
          required: false,
        },
        {
          model: User,
          as: 'creator', // Must match Quotation model
          attributes: ['userId', 'name', 'username'],
          required: false,
        },
      ],
    });

    if (quotations.length === 0) {
      return res.status(200).json({
        quotationType: scope?.type,
        data: [],
        pagination: {
          total: totalQuotations,
          page,
          limit,
          totalPages: 0,
        },
      });
    }

    // =====================================
    // MongoDB Items Enrichment
    // =====================================
    const quotationIds = quotations.map((q) => q.quotationId);
    const validDays = await pipeline.validityDays();

    const mongoItems = await QuotationItem.find({
      quotationId: { $in: quotationIds },
    }).lean();

    const itemsMap = {};
    mongoItems.forEach((itemDoc) => {
      itemsMap[itemDoc.quotationId] = itemDoc.items || [];
    });

    // =====================================
    // Final Response with Flattened Fields
    // =====================================
    const enrichedQuotations = quotations.map((q) => {
      const plain = q.toJSON();

      return {
        ...plain,
        quotationType: scope ? scope.resolve(plain) : plain.quotationType,
        validTill: pipeline.validTill(plain, validDays),
        items: itemsMap[plain.quotationId] || [],

        // Flattened fields (Best for Reports / PDF)
        customerName: plain.customer?.name || plain.customer?.companyName || 'Walk-in Customer',

        createdByName: plain.creator?.name || 'Unknown',

        // Keep original nested objects for flexibility
        customer: plain.customer,
        creator: plain.creator,
      };
    });

    return res.status(200).json({
      quotationType: scope?.type,
      data: enrichedQuotations,
      pagination: {
        total: totalQuotations,
        page,
        limit,
        totalPages: Math.ceil(totalQuotations / limit),
      },
    });
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ message: error.message });
    console.error('Get All Quotations Error:', error);
    return res.status(500).json({
      message: 'Error fetching quotations',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
};

// Delete a quotation and its items
exports.deleteQuotation = async (req, res) => {
  try {
    const quotation = await Quotation.findByPk(req.params.id);
    if (!quotation) {
      return res.status(404).json({ message: 'Quotation not found' });
    }
    // Check if user is admin, super admin, or the creator
    if (
      !req.user.roles.includes('ADMIN') &&
      !req.user.roles.includes('SUPER_ADMIN') &&
      req.user.userId !== quotation.createdBy
    ) {
      return res.status(403).json({
        message:
          'Unauthorized: Only admins, super admins, or the creator can delete this quotation',
      });
    }
    await Quotation.destroy({
      where: { quotationId: req.params.id },
    });
    await QuotationItem.deleteOne({ quotationId: req.params.id });
    await logActivity({
      userId: req.user?.userId,
      contextTag: 'SALES',
      subContext: 'QUOTATION',
      action: 'DELETE_QUOTATION',
      entityId: quotation.quotationId,
      entityName: quotation.reference_number || quotation.quotationId,
      description: `Quotation ${quotation.reference_number || quotation.quotationId} deleted`,

      oldValues: {
        quotationId: quotation.quotationId,
        referenceNumber: quotation.reference_number,
        createdBy: quotation.createdBy,
        customerId: quotation.customerId,
      },

      metadata: {
        deletionType: 'HARD_DELETE',

        isAdminAction: req.user.roles.includes('ADMIN'),
        isOwnerAction: req.user.userId === quotation.createdBy,

        warning: 'Quotation permanently deleted',

        hasMongoCleanup: true,
      },

      req,
    });
    res.status(200).json({ message: 'Quotation deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getQuotationVersions = async (req, res) => {
  try {
    const { id } = req.params;

    const versions = await QuotationVersion.find({ quotationId: id })
      .sort({ version: -1 }) // ← NEWEST FIRST (critical for UX)
      .lean(); // ← Important: removes Mongoose wrappers

    if (!versions || versions.length === 0) {
      return res.status(404).json({ message: 'No versions found' });
    }

    // Transform to clean, predictable shape
    const cleanedVersions = versions.map((v) => ({
      version: v.version,
      updatedBy: v.updatedBy || 'Unknown',
      updatedAt: v.updatedAt,
      // Use saved PostgreSQL data if available, fallback to stored
      finalAmount: v.quotationData?.finalAmount || 0,
      document_title: v.quotationData?.document_title || 'Untitled Quotation',
      customerId: v.quotationData?.customerId,
      quotation_date: v.quotationData?.quotation_date,
      // Items count
      itemCount: (v.quotationItems || []).length,
      // Full data for restore
      quotationData: v.quotationData,
      quotationItems: v.quotationItems || [],
    }));

    res.status(200).json(cleanedVersions);
  } catch (error) {
    res.status(500).json({
      error: 'Failed to retrieve versions',
      details: error.message,
    });
  }
};

// ─────────────────────────────────────────────────────────────
// New quotation format: server-made PDF and customer share links
// ─────────────────────────────────────────────────────────────
const { buildQuotationPdf, buildDraftQuotationPdf } = require('./quotation-pdf');
const { signShare } = require('../../lib/shareToken');

// GET /api/quotation/:id/pdf?style=detailed|compact|areawise&cover=1&version=N&download=1
exports.getQuotationPdf = async (req, res) => {
  try {
    const { buffer, filename, pageLabels } = await buildQuotationPdf(req.params.id, {
      style: req.query.style,
      exportOptions: req.query.exportOptions ? JSON.parse(req.query.exportOptions) : {},
      // no "cover" in the link → the cover-page setting decides
      cover:
        req.query.cover == null || req.query.cover === ''
          ? null
          : ['1', 'true', 'yes'].includes(String(req.query.cover)),
      version: req.query.version || null,
    });
    res.setHeader('X-Quotation-Pages', encodeURIComponent(JSON.stringify(pageLabels)));
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-Quotation-Pages');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${req.query.download ? 'attachment' : 'inline'}; filename="${filename}"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.send(buffer);
  } catch (err) {
    console.error('Quotation PDF:', err);
    return res.status(err.status || 500).json({ message: err.message || 'Could not make the PDF' });
  }
};

// POST /api/quotation/preview-pdf { draft, style, cover } → PDF of an unsaved quotation (cart preview)
exports.previewDraftPdf = async (req, res) => {
  try {
    const draft = req.body?.draft || {};
    if (!Array.isArray(draft.products) || !draft.products.length)
      return res.status(400).json({ message: 'Add products to preview' });
    const { buffer } = await buildDraftQuotationPdf(draft, {
      style: req.body?.style,
      cover: req.body?.cover == null ? null : Boolean(req.body.cover),
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Quotation-draft.pdf"');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(buffer);
  } catch (err) {
    console.error('Draft quotation PDF:', err);
    return res.status(err.status || 500).json({ message: err.message || 'Could not make the PDF' });
  }
};

// POST /api/quotation/:id/share { style, cover, days } → a link the customer can open without logging in
exports.createShareLink = async (req, res) => {
  try {
    const quotation = await Quotation.findByPk(req.params.id, {
      attributes: ['quotationId', 'reference_number', 'customerId', 'finalAmount'],
    });
    if (!quotation) return res.status(404).json({ message: 'Quotation not found' });
    const style = ['detailed', 'compact', 'areawise'].includes(req.body?.style)
      ? req.body.style
      : 'detailed';
    const days = Math.min(Math.max(Number(req.body?.days) || 30, 1), 90);
    const token = signShare(
      {
        t: 'q',
        id: quotation.quotationId,
        s: style,
        c: req.body?.cover == null ? null : req.body.cover ? 1 : 0,
      },
      days,
    );
    const base = (process.env.PUBLIC_BACKEND_URL || `${req.protocol}://${req.get('host')}`).replace(
      /\/+$/,
      '',
    );
    const url = `${base}/api/public/q/${token}.pdf`;
    const customer = quotation.customerId
      ? await Customer.findByPk(quotation.customerId, { attributes: ['name', 'mobileNumber'] })
      : null;
    const itemsDoc = await QuotationItem.findOne({ quotationId: quotation.quotationId }).lean();
    const full = await Quotation.findByPk(quotation.quotationId);
    const total = calculateTotals(
      itemsDoc?.items || [],
      full.extraDiscount || 0,
      full.extraDiscountType || 'percent',
      full.shippingAmount || 0,
      full.gst || 0,
      full,
    ).finalAmount;
    const amount = Number(total || quotation.finalAmount || 0).toLocaleString('en-IN', {
      maximumFractionDigits: 0,
    });
    const message = `Dear ${customer?.name || 'Sir/Madam'}, please find our quotation ${quotation.reference_number} for ₹${amount}: ${url}\n— CM Trading Co.`;
    const phone = String(customer?.mobileNumber || '').replace(/\D/g, '');
    const waPhone = phone.length === 10 ? `91${phone}` : phone;
    await pipeline.markSent(quotation.quotationId, { userId: req.user?.userId }).catch(() => {});
    logActivity({
      userId: req.user?.userId,
      contextTag: ActivityLog.CONTEXT_TAGS?.SALES || 'SALES',
      subContext: 'QUOTATION',
      action: 'SHARE_LINK_CREATED',
      entityId: quotation.quotationId,
      entityName: quotation.reference_number,
      description: `Share link created for quotation ${quotation.reference_number} (${days} days)`,
    });
    return res.json({
      url,
      expiresInDays: days,
      message,
      whatsapp: `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// ───────────────────────── Pipeline ─────────────────────────
const pipelineFail = (res, err) =>
  res.status(err.status || 500).json({ message: err.message || 'Request failed' });

// GET /api/quotation/pipeline/summary?mine=1
exports.pipelineSummary = async (req, res) => {
  try {
    const scope = await quotationListScope(req.query.quotationType);
    const data = await pipeline.summary({ createdBy: req.query.mine ? req.user?.userId : null, scope });
    res.json({
      ...data,
      quotationType: scope?.type,
      statuses: pipeline.STATUSES,
      lostReasons: pipeline.LOST_REASONS,
      channels: pipeline.CHANNELS,
    });
  } catch (err) {
    pipelineFail(res, err);
  }
};

// PATCH /api/quotation/:id/status { status, lostReason, lostNote }
exports.updateStatus = async (req, res) => {
  try {
    const q = await pipeline.setStatus(req.params.id, req.body?.status, {
      userId: req.user?.userId,
      lostReason: req.body?.lostReason,
      lostNote: req.body?.lostNote,
      req,
    });
    res.json({ message: `Quotation marked ${q.status.toLowerCase()}`, quotation: q });
  } catch (err) {
    pipelineFail(res, err);
  }
};

// GET /api/quotation/:id/followups
exports.listFollowUps = async (req, res) => {
  try {
    res.json({ data: await pipeline.listFollowUps(req.params.id) });
  } catch (err) {
    pipelineFail(res, err);
  }
};

// POST /api/quotation/:id/followups { channel, note, nextDate }
exports.addFollowUp = async (req, res) => {
  try {
    const f = await pipeline.addFollowUp(req.params.id, { ...req.body, userId: req.user?.userId });
    res.status(201).json({ message: 'Follow-up saved', followUp: f });
  } catch (err) {
    pipelineFail(res, err);
  }
};

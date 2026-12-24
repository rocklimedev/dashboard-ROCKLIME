const { applyChange } = require('./gate-pass-changes');
const { QueryTypes } = require('sequelize');

async function gatePasses({ from, to, search, orderId, page = 1, limit = 50 } = {}) {
  const { sequelize, Product } = require('../../models');
  const {
    gatePassMovement,
    gatePassItems,
    gatePassSnapshot,
    gatePassProducts,
  } = require('./gate-pass-data');
  const { manualPass } = require('./manual-gate-pass');
  const where = ['gp.deletedAt IS NULL'];
  const manualWhere = ['1=1'];
  const r = {};
  if (orderId) {
    where.push('d.orderId = :orderId');
    manualWhere.push("JSON_UNQUOTE(JSON_EXTRACT(m.document, '$.orderId')) = :orderId");
    r.orderId = String(orderId);
  }
  if (from) {
    where.push('DATE(COALESCE(gp.timeOut, d.dispatchDate, d.createdAt)) >= :from');
    manualWhere.push('DATE(m.timeOut) >= :from');
    r.from = from;
  }
  if (to) {
    where.push('DATE(COALESCE(gp.timeOut, d.dispatchDate, d.createdAt)) <= :to');
    manualWhere.push('DATE(m.timeOut) <= :to');
    r.to = to;
  }
  if (search) {
    where.push(
      `(CONCAT('GP-', d.orderNo, '-', d.dispatchNumber) LIKE :s OR q.reference_number LIKE :s
        OR c.name LIKE :s OR c.companyName LIKE :s OR d.vehicleNo LIKE :s OR d.driverName LIKE :s
        OR d.lrNumber LIKE :s OR d.trackingNumber LIKE :s OR CAST(gp.document AS CHAR) LIKE :s)`,
    );
    manualWhere.push(
      `(CONCAT('GP-M-', m.id) LIKE :s OR ${[
        'issuedTo',
        'destination',
        'vehicleNo',
        'driverCarrier',
        'reference',
      ]
        .map((field) => `JSON_UNQUOTE(JSON_EXTRACT(m.document, '$.${field}')) LIKE :s`)
        .join(' OR ')})`,
    );
    r.s = `%${String(search).trim()}%`;
  }
  const lim = Math.max(1, Math.min(Math.trunc(Number(limit)) || 50, 200));
  const currentPage = Number(page);
  const off =
    Number.isSafeInteger(currentPage) && currentPage > 1
      ? Math.min(currentPage - 1, Math.floor(Number.MAX_SAFE_INTEGER / lim)) * lim
      : 0;
  const sql = `FROM order_dispatches d
    LEFT JOIN dispatch_gate_passes gp ON gp.dispatchId = d.id
    LEFT JOIN orders o ON o.id = d.orderId
    LEFT JOIN quotations q ON q.quotationId = COALESCE(d.quotationId, o.quotationId)
    LEFT JOIN customers c ON c.customerId = COALESCE(o.createdFor, q.customerId)
    LEFT JOIN addresses a ON a.addressId = COALESCE(o.shipTo, q.shipTo)
    LEFT JOIN users u ON u.userId = d.dispatchedBy`;
  const candidates = `
    SELECT d.id, 'dispatch' AS source, COALESCE(gp.timeOut, d.dispatchDate, d.createdAt) AS timeOut
    ${sql} WHERE ${where.join(' AND ')}
    UNION ALL
    SELECT m.id, 'manual' AS source, m.timeOut
    FROM manual_gate_passes m WHERE ${manualWhere.join(' AND ')}
  `;
  const [pageRows, total] = await Promise.all([
    sequelize.query(
      `SELECT id, source FROM (${candidates}) passes
       ORDER BY timeOut DESC, id DESC, source LIMIT ${lim} OFFSET ${off}`,
      { replacements: r, type: QueryTypes.SELECT },
    ),
    sequelize.query(`SELECT COUNT(*) AS n FROM (${candidates}) passes`, {
      replacements: r,
      type: QueryTypes.SELECT,
    }),
  ]);
  const dispatchIds = pageRows.filter((row) => row.source === 'dispatch').map((row) => row.id);
  const manualIds = pageRows.filter((row) => row.source === 'manual').map((row) => row.id);
  const [rows, manuals] = await Promise.all([
    dispatchIds.length
      ? sequelize.query(
          `SELECT gp.document AS passDocument, d.id, d.orderId, d.orderNo, d.dispatchNumber, d.totalQuantity, d.status, d.vehicleNo,
              d.driverName, d.driverPhone, d.transporter, d.carrier, d.lrNumber, d.receivedBy,
              d.dispatchDate, d.createdAt, d.deliveredAt, d.gatePassLink, d.invoiceLink, d.remarks,
              d.items, d.documentSnapshot, q.quotationId, COALESCE(d.quotationRef, q.reference_number) AS quotationRef,
              c.name AS customer, c.companyName, c.mobileNumber, c.phone2,
              a.street, a.city, a.state, a.postalCode, COALESCE(NULLIF(u.name, ''), u.username) AS issuedBy
       ${sql}
       WHERE gp.deletedAt IS NULL AND d.id IN (:ids)`,
          { replacements: { ids: dispatchIds }, type: QueryTypes.SELECT },
        )
      : [],
    manualIds.length
      ? sequelize.query('SELECT id, document FROM manual_gate_passes WHERE id IN (:ids)', {
          replacements: { ids: manualIds },
          type: QueryTypes.SELECT,
        })
      : [],
  ]);
  const { gatePassLink } = require('./gate-pass');
  const products = await gatePassProducts(Product, rows);
  const dispatches = rows.map(
    ({
      passDocument,
      documentSnapshot,
      companyName,
      mobileNumber,
      phone2,
      street,
      city,
      state,
      postalCode,
      issuedBy,
      ...d
    }) => {
      const snapshot = gatePassSnapshot(documentSnapshot);
      const movement = gatePassMovement(d, {
        customer: snapshot?.customer || { name: d.customer, companyName, mobileNumber, phone2 },
        ship: snapshot?.shipTo || { street, city, state, postalCode },
        issuedBy,
        quotationRef: d.quotationRef,
      });
      return applyChange(
        {
          ...d,
          ...movement,
          source: 'dispatch',
          items: gatePassItems(d, snapshot, products),
          totalQuantity: Number(d.totalQuantity) || 0,
          printLink: gatePassLink(d),
          uploaded:
            d.gatePassLink && !String(d.gatePassLink).includes('/public/gp/')
              ? d.gatePassLink
              : null,
        },
        passDocument,
      );
    },
  );
  const byKey = new Map(
    [...dispatches, ...manuals.map(manualPass)].map((pass) => [`${pass.source}:${pass.id}`, pass]),
  );
  return {
    data: pageRows.map((row) => byKey.get(`${row.source}:${row.id}`)).filter(Boolean),
    total: Number(total[0]?.n) || 0,
  };
}

module.exports = { gatePasses };

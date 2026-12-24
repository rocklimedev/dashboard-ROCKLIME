const { asList } = require('./dispatch-document');

function gatePassNumber(dispatch) {
  return `GP-${dispatch.orderNo}-${dispatch.dispatchNumber}`;
}

function gatePassMovement(dispatch, { customer, ship, issuedBy, quotationRef } = {}) {
  const address = [ship?.street, ship?.city, ship?.state, ship?.postalCode]
    .filter((value) => value && value !== '--')
    .join(', ');
  const orderRef = dispatch.orderId || !quotationRef ? `#${dispatch.orderNo}` : quotationRef;
  return {
    gpNo: gatePassNumber(dispatch),
    type: dispatch.gatePassType === 'RETURNABLE' ? 'RETURNABLE' : 'NON_RETURNABLE',
    issuedTo: customer?.name || customer?.companyName || '',
    destination: [customer?.companyName, address].filter(Boolean).join(' · '),
    contact: customer?.mobileNumber || customer?.phone2 || '',
    reference: orderRef,
    timeOut: dispatch.dispatchDate || dispatch.createdAt,
    expectedReturn: dispatch.expectedReturn || null,
    actualReturn: dispatch.actualReturn || null,
    vehicleNo: dispatch.vehicleNo,
    driverCarrier: [
      ...new Set(
        [
          dispatch.driverName,
          dispatch.driverPhone,
          dispatch.transporter || dispatch.carrier,
        ].filter(Boolean),
      ),
    ].join(' · '),
    purpose: dispatch.purpose || 'Sales dispatch',
    authorisedBy: dispatch.authorisedBy || issuedBy || '',
    department: dispatch.department || '',
  };
}

function gatePassItems(dispatch, snapshot, products = {}) {
  const snapshotItems = asList(snapshot?.items);
  return asList(dispatch.items)
    .filter(Boolean)
    .map((item, index) => {
      const saved =
        snapshotItems[index]?.productId === item.productId
          ? snapshotItems[index]
          : snapshotItems.find((line) => line?.productId === item.productId);
      const product = products[item.productId];
      return {
        name: [
          item.name || saved?.name || product?.name || 'Item',
          item.description || saved?.description,
        ]
          .filter(Boolean)
          .join('\n'),
        code:
          item.productCode ||
          item.product_code ||
          saved?.productCode ||
          product?.product_code ||
          '',
        quantity: Number(item.quantity ?? item.qty) || 0,
        unit:
          item.unit ||
          item.uom ||
          saved?.unit ||
          saved?.uom ||
          snapshot?.productInfo?.[saved?.snapshotInfoKey || item.productId]?.unit ||
          'pcs',
        remarks: item.remarks || item.remark || saved?.remarks || saved?.remark || '',
      };
    });
}

function gatePassSnapshot(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function gatePassProducts(Product, dispatches) {
  const ids = [
    ...new Set(
      dispatches
        .flatMap((dispatch) => asList(dispatch.items))
        .map((item) => item?.productId)
        .filter(Boolean),
    ),
  ];
  const products = ids.length
    ? await Product.findAll({
        where: { productId: ids },
        attributes: ['productId', 'name', 'product_code'],
        raw: true,
      })
    : [];
  return Object.fromEntries(products.map((product) => [product.productId, product]));
}

module.exports = { gatePassMovement, gatePassItems, gatePassSnapshot, gatePassProducts };

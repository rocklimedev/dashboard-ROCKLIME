const { asList } = require('./dispatch-document');
const { enrichQuotation, renderQuotationPdf } = require('../quotations/quotation-pdf');
const { getSetting } = require('../settings/settings.service');
const { configuredDocumentExportFilename } = require('../../lib/documentExportFilename');
const { renderSalesOrderPdf } = require('./sales-order-pdf');

function orderDocument(order) {
  return {
    quotation: {
      customerId: order.createdFor,
      createdBy: order.createdBy,
      shipTo: order.shipTo,
      reference_number: String(order.orderNo),
      document_title: order.description || '',
      quotation_date: order.createdAt,
      due_date: order.dueDate,
      shippingAmount: order.shipping,
      gst: order.gst,
      discountMode: order.discountMode,
      gstBasis: order.gstBasis,
      extraDiscount: order.extraDiscount,
      extraDiscountType: order.extraDiscountType || 'fixed',
      floors: order.floors || [],
    },
    // Saved order line totals are authoritative, including negotiated prices.
    items: asList(order.products).map((item) => {
      const qty = Number(item.quantity ?? item.qty ?? 1);
      const total = Number(item.total);
      if (item.total == null || !Number.isFinite(total) || !qty) return item;
      return { ...item, flatPrice: total / qty + (Number(item.additionalDiscount) || 0) };
    }),
  };
}

async function pdf(req, res) {
  try {
    const { Order } = require('../../models');
    const order = await Order.findByPk(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    let exportOptions;
    try {
      exportOptions = JSON.parse(req.query.exportOptions || '{}');
    } catch {
      return res.status(400).json({ message: 'Invalid export options' });
    }
    const source = orderDocument(order);
    const [data, company, settings] = await Promise.all([
      enrichQuotation(source.quotation, source.items),
      getSetting('company'),
      getSetting('quotation'),
    ]);
    const { buffer, filename, pageLabels } = await renderQuotationPdf(data, {
      company,
      settings,
      documentLabel: 'Order',
      style: req.query.style,
      cover: false,
      exportOptions,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${filename}"`,
    );
    res.setHeader('X-Quotation-Pages', encodeURIComponent(JSON.stringify(pageLabels)));
    res.send(buffer);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
}

async function downloadSalesOrder(req, res) {
  try {
    const { Order } = require('../../models');
    const record = await Order.findByPk(req.params.id, {
      include: [
        { association: 'customer' },
        { association: 'shippingAddress' },
        { association: 'assignedUser', attributes: ['name', 'username'] },
        { association: 'creator', attributes: ['name', 'username'] },
        { association: 'quotation', attributes: ['reference_number', 'products'] },
      ],
    });
    if (!record) return res.status(404).json({ message: 'Order not found' });
    const order = record.toJSON();
    const savedItems = asList(order.products);
    const items = savedItems.length ? savedItems : asList(order.quotation?.products);
    const company = await getSetting('company');
    const [buffer, filename] = await Promise.all([
      renderSalesOrderPdf(order, items, company),
      configuredDocumentExportFilename({
        documentType: 'order',
        customerName: order.customer?.name || order.customer?.companyName,
        documentNumber: order.orderNo,
        date: order.createdAt,
      }),
    ]);
    res.attachment(filename);
    return res.send(buffer);
  } catch (error) {
    return res.status(error.status || 500).json({ message: 'Failed to download the sales order' });
  }
}

module.exports = { orderDocument, pdf, downloadSalesOrder };

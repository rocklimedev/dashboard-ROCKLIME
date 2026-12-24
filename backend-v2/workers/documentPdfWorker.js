const { parentPort, workerData } = require('node:worker_threads');

async function render({ typeCode, sourceId: id }) {
  if (typeCode === 'credit_note')
    return require('../modules/orders/credit-note-pdf')(workerData.note);
  const pdf = require('../modules/quotations/quotation-pdf');
  switch (typeCode) {
    case 'quotation':
      return pdf.buildQuotationPdf(id);
    case 'invoice':
      return require('../modules/invoices/invoice-pdf').buildInvoicePdf(id);
    case 'gate_pass':
      return require('../modules/orders/gate-pass').buildGatePass(id, 'dispatch');
    case 'delivery_challan': {
      const challan = await require('../models').DeliveryChallan.findByPk(id);
      const buffer = await require('../modules/orders/delivery-challan').renderDeliveryChallan(
        challan,
      );
      return { buffer, filename: challan.challanNo + '.pdf' };
    }
    case 'dispatch':
    case 'order': {
      const { getSetting } = require('../modules/settings/settings.service');
      const dispatch = typeCode === 'dispatch';
      let data;
      if (dispatch) {
        data = (await require('../modules/orders/quotation-dispatch.controller').dispatchData(id))
          .document;
      } else {
        const order = await require('../models').Order.findByPk(id);
        const source = require('../modules/orders/order-document').orderDocument(order);
        data = await pdf.enrichQuotation(source.quotation, source.items);
      }
      const [company, settings] = await Promise.all([
        getSetting('company'),
        getSetting('quotation'),
      ]);
      return pdf.renderQuotationPdf(data, {
        company,
        settings,
        documentLabel: dispatch ? 'Dispatch' : 'Order',
        cover: dispatch ? null : false,
        exportOptions: {},
      });
    }
    default:
      throw new Error('Unsupported PDF type');
  }
}
if (parentPort)
  render(workerData)
    .then(({ buffer, filename }) => parentPort.postMessage({ buffer, filename }))
    .catch((error) => {
      throw error;
    });

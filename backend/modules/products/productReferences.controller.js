const models = require('../../models');
const { loadReferences } = require('./productReferences');
const { createProductDeletionService } = require('./product-delete.service');
const QuotationItem = require('../quotations/models/quotation-item.model');
const QuotationVersion = require('../quotations/models/quotation-version.model');
const OrderItem = require('../orders/models/order-item.model');
const PoItem = require('../purchase-order/models/po-item.model');
const FgsItem = require('../purchase-order/models/fgs-item.model');
const productDeletion = createProductDeletionService(models);

module.exports = async (req, res) => {
  try {
    const product = await models.Product.findByPk(req.params.productId);
    if (!product) return res.status(404).json({ message: 'Product not found' });
    const report = await productDeletion.preview([product.productId]);
    const references = await loadReferences(
      { ...models, QuotationItem, QuotationVersion, OrderItem, PoItem, FgsItem },
      product.productId,
      report.references,
    );
    res.json({ references });
  } catch (error) {
    console.error('Product references error:', error);
    res.status(500).json({ message: 'Could not load product references' });
  }
};

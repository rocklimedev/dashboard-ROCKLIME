const router = require('express').Router();
const { QueryTypes } = require('sequelize');
const { DeliveryChallan, OrderDispatch, sequelize } = require('../../models');
const { renderDeliveryChallan } = require('./delivery-challan');

const handle = (handler) => async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    await handler(req, res);
  } catch (error) {
    if (!error.status) {
      console.error('Delivery challan request failed', error.original?.code || error.name);
    }
    res.status(error.status || 500).json({
      message: error.status ? error.message : 'Could not load delivery challans.',
    });
  }
};

router.get(
  '/',
  handle(async (req, res) => {
    const page = Math.min(1000000, Math.max(1, parseInt(req.query.page, 10) || 1));
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const search = String(req.query.search || '')
      .trim()
      .slice(0, 150);
    const source = `FROM order_dispatches d
    LEFT JOIN delivery_challans c ON d.id = c.dispatchId COLLATE utf8mb4_bin
    WHERE d.status = 'DELIVERED'
    ${search ? 'AND (d.orderNo LIKE :search OR d.quotationRef LIKE :search OR d.receivedBy LIKE :search OR c.challanNo LIKE :search)' : ''}`;
    const options = {
      type: QueryTypes.SELECT,
      replacements: { search: `%${search}%`, limit, offset: (page - 1) * limit },
    };
    const [data, [count]] = await Promise.all([
      sequelize.query(
        `SELECT d.id, d.orderId, d.orderNo, d.quotationRef, d.dispatchNumber,
              d.deliveredAt, d.receivedBy, d.totalQuantity, c.challanNo
       ${source}
       ORDER BY d.deliveredAt DESC, d.id DESC LIMIT :limit OFFSET :offset`,
        options,
      ),
      sequelize.query(`SELECT COUNT(*) AS total ${source}`, options),
    ]);
    res.json({ data, total: Number(count.total) });
  }),
);

async function loadDetails(dispatchId) {
  const dispatch = await OrderDispatch.findOne({
    where: { id: dispatchId, status: 'DELIVERED' },
    attributes: [
      'id',
      'orderId',
      'orderNo',
      'quotationRef',
      'dispatchNumber',
      'deliveredAt',
      'receivedBy',
      'totalQuantity',
    ],
  });
  if (!dispatch) throw Object.assign(new Error('Delivered dispatch not found.'), { status: 404 });
  const challan = await DeliveryChallan.findByPk(dispatchId);
  return { dispatch, challan };
}

router.get(
  '/:id',
  handle(async (req, res) => {
    res.json(await loadDetails(req.params.id));
  }),
);

router.get(
  '/:id/pdf',
  handle(async (req, res) => {
    const { challan } = await loadDetails(req.params.id);
    if (!challan)
      return res.status(404).json({ message: 'Generate the challan to preview its PDF.' });
    const pdf = await renderDeliveryChallan(challan);
    const filename = challan.challanNo.replace(/[^a-zA-Z0-9_-]/g, '-') + '.pdf';
    res.set('Content-Disposition', `inline; filename="${filename}"`).type('pdf').send(pdf);
  }),
);

module.exports = router;

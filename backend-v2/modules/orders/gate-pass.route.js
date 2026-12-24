const router = require('express').Router();
const { gatePasses } = require('./gate-pass-register');
const { buildGatePass, getGatePass } = require('./gate-pass');
const { saveManualPass, sourceOrders } = require('./manual-gate-pass');

const { changeDispatchPass, deletePass } = require('./gate-pass-changes');

const send = (handler) => async (req, res) => {
  try {
    res.json(await handler(req));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Request failed' });
  }
};

router.get(
  '/',
  send((req) => gatePasses(req.query)),
);
router.get(
  '/sources/orders',
  send((req) => sourceOrders(req.query)),
);
router.get(
  '/sources/dispatch/:id',
  send((req) => getGatePass(req.params.id, { original: true })),
);
router.get(
  '/:id',
  send((req) => getGatePass(req.params.id)),
);
router.get('/:id/pdf', async (req, res) => {
  try {
    const { id } = req.params;
    const manual = id.startsWith('manual-');
    const { buffer, filename } = await buildGatePass(
      manual ? id.slice(7) : id,
      manual ? 'manual' : 'dispatch',
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(buffer);
  } catch (err) {
    res
      .status(err.status || 500)
      .json({ message: err.message || 'Could not generate the gate pass PDF' });
  }
});
router.post(
  '/',
  send((req) => saveManualPass(req.body)),
);
router.put(
  '/:id',
  send((req) => {
    if (!req.params.id.startsWith('manual-')) return changeDispatchPass(req.params.id, req.body);
    return saveManualPass(req.body, req.params.id.slice(7));
  }),
);

router.delete(
  '/:id',
  send((req) => deletePass(req.params.id)),
);

module.exports = router;

const router = require('express').Router();
const { pricing } = require('./pricing');
const db = require('../../models');
for (const action of ['preview', 'commit']) {
  router.post('/' + action, async (req, res) => {
    try {
      res.json(await pricing(db, req.body, req.user.userId, action === 'commit'));
    } catch (error) {
      if (!error.status) console.error('Pricing import failed', error);
      res
        .status(error.status || 500)
        .json({
          message: error.status
            ? error.message
            : 'Pricing import failed. Refresh and preview again.',
        });
    }
  });
}
module.exports = router;

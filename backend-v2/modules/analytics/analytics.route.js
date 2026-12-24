const express = require('express');
const router = express.Router();
const { auth } = require('../../middleware/auth');
const { can } = require('../../middleware/permission');
const { buildAppDashboard } = require('./analytics.service');

const ADMIN = ['SUPER_ADMIN', 'ADMIN', 'DEVELOPER'];

// Same module the frontend app registry checks for each app.
const APP_ACCESS = {
  crm: { module: 'crm' },
  quotations: { module: 'quotations' },
  orders: { module: 'orders' },
  catalogue: { module: 'products' },
  reports: { module: 'orders' },
  settings: { adminOnly: true },
};

router.use(auth);

/** GET /api/analytics/apps/:appKey?from=&to= : the dashboard for one app. */
router.get('/apps/:appKey', async (req, res, next) => {
  const access = APP_ACCESS[req.params.appKey];
  if (!access) return res.status(404).json({ message: 'Unknown app.' });
  try {
    const roles = req.user?.roles || [];
    const allowed = access.adminOnly
      ? roles.some((r) => ADMIN.includes(r))
      : await can(req.user, access.module, 'view');
    if (!allowed) {
      return res.status(403).json({ message: 'You do not have access to this dashboard.' });
    }
    res.json(await buildAppDashboard(req.params.appKey, req.query));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ message: err.message });
    next(err);
  }
});

module.exports = router;

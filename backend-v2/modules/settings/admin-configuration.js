const EXPORT_DEFAULTS = {
  quotation: '{customer} - {number} - {date}',
  order: '{customer} - {number} - {date}',
  purchase: '{customer} - {number} - {date}',
  dateFormat: 'DD-MM-YYYY',
};
const EXTRA_DEFAULTS = { documentExports: EXPORT_DEFAULTS, apps: { entries: [], routeRestrictions: [] } };

// Apps renamed over time. Saved registry entries under an old key are moved to the new key.
const APP_KEY_ALIASES = { operations: 'inventory' };
const APP_NAME_ALIASES = {
  inventory: { previous: 'operations', current: 'Inventory' },
  reports: { previous: 'reports', current: 'Command Center' },
};

/** Map saved app-registry entries onto current keys, keeping one entry per key. */
function normalizeAppEntries(entries) {
  if (!Array.isArray(entries)) return [];
  const current = new Set(entries.filter(Boolean).map((e) => e.key));
  const seen = new Set();
  const out = [];
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    const alias = !e.custom && APP_KEY_ALIASES[e.key];
    // A saved entry under the new key wins over a legacy one.
    if (alias && current.has(alias)) continue;
    const key = alias || e.key;
    if (seen.has(key)) continue;
    seen.add(key);
    const rename = !e.custom && Object.hasOwn(APP_NAME_ALIASES, key) && APP_NAME_ALIASES[key];
    const name = rename && typeof e.name === 'string' && e.name.trim().toLowerCase() === rename.previous
      ? rename.current
      : e.name;
    out.push(alias || name !== e.name ? { ...e, key, name } : e);
  }
  return out;
}
const invalid = (message) => {
  throw Object.assign(new Error(message), { status: 400 });
};
function validateConfiguration(key, patch) {
  if (key === 'documentExports') {
    for (const type of ['quotation', 'order', 'purchase']) {
      if (
        patch[type] !== undefined &&
        (typeof patch[type] !== 'string' ||
          patch[type].length > 180 ||
          !patch[type].includes('{number}') ||
          /[\\/:*?"<>|]/.test(patch[type]) ||
          [...patch[type]].some((character) => character.charCodeAt(0) < 32) ||
          /\{[^}]*\}/g.test(patch[type].replace(/\{(customer|number|date)\}/g, '')))
      )
        invalid('Filename formats must include {number} and may use {customer} and {date}.');
    }
    if (
      patch.dateFormat !== undefined &&
      !['DD-MM-YYYY', 'YYYY-MM-DD', 'DD-MMM-YYYY'].includes(patch.dateFormat)
    )
      invalid('Invalid date format');
  }
  if (key === 'apps') {
    if (patch.routeRestrictions !== undefined) {
      const rules = patch.routeRestrictions;
      const seen = new Set();
      if (!Array.isArray(rules) || rules.length > 500) invalid('Invalid route restrictions');
      for (const rule of rules) {
        if (
          !rule || typeof rule.path !== 'string' || rule.path.length > 250 ||
          !/^\/(?!\/)[a-zA-Z0-9/:?=&_%.*-]+$/.test(rule.path) ||
          seen.has(rule.path) || !Array.isArray(rule.lockedRoles) ||
          rule.lockedRoles.some((role) => typeof role !== 'string' || !role.trim() || role.length > 80)
        ) invalid('Invalid route restriction');
        seen.add(rule.path);
      }
      if (patch.entries === undefined) return;
    }
    if (!Array.isArray(patch.entries) || patch.entries.length > 50) invalid('Invalid app registry');
    const keys = new Set();
    for (const app of patch.entries) {
      if (
        !app ||
        !/^[a-z][a-z0-9-]{0,49}$/.test(app.key) ||
        keys.has(app.key) ||
        typeof app.name !== 'string' ||
        !app.name.trim() ||
        app.name.length > 80 ||
        !Array.isArray(app.lockedRoles) ||
        app.lockedRoles.some((r) => typeof r !== 'string' || r.length > 80) ||
        (app.enabled !== undefined && typeof app.enabled !== 'boolean')
      )
        invalid('Invalid app registry entry');
      keys.add(app.key);
      if (
        app.custom &&
        (typeof app.home !== 'string' ||
          !/^\/(?!\/)[a-zA-Z0-9/?=&_%.-]+$/.test(app.home) ||
          (!app.adminOnly && !/^[a-zA-Z][a-zA-Z0-9_-]{0,49}$/.test(app.module || '')))
      )
        invalid('Custom apps require an internal page and permission module');
    }
  }
}
module.exports = { EXTRA_DEFAULTS, validateConfiguration, normalizeAppEntries, APP_KEY_ALIASES };

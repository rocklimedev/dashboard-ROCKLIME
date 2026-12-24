import { APPS, appForPath } from '../../apps/registry';
import routes from '../../router/routes';

const groups = new Map();
const paths = new Set();

function add(path, name, owner) {
  if (paths.has(path)) return;
  paths.add(path);
  const key = owner || 'shared-pages';
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push({ path, name });
}

// Include tab links and use the same labels and ownership as the app menu.
for (const app of APPS) {
  for (const item of app.items) add(item.to, item.label, app.key);
}

function collect(entries) {
  for (const { path, name, element, publicPage, submenu, children } of entries) {
    if (path?.startsWith('/') && element && !publicPage && !['/', '/apps'].includes(path)) {
      const owner =
        path === '/settings/printable-reports'
          ? 'reports'
          : ['/operations', '/operations/*', '/bulk-import'].includes(path)
            ? 'catalogue'
            : appForPath(path)?.key;
      add(path, name || path, owner);
      if (children) collect(children);
    }
    if (submenu) collect(submenu);
  }
}
collect(routes);

export default groups;

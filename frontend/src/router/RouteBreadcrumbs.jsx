import { Breadcrumb } from 'antd';
import { Link, useLocation } from 'react-router-dom';
import useApps from '../apps/useApps';
import { appForPath } from '../apps/registry';

export default function RouteBreadcrumbs({ name }) {
  const { pathname, search } = useLocation();
  const apps = useApps();
  if (pathname === '/' || pathname === '/apps') return null;
  const app = appForPath(
    pathname,
    apps.filter((entry) => !entry.locked),
    search,
  );
  const params = new URLSearchParams(search);
  const items = app?.items || [];
  const current =
    items.find(({ to }) => {
      const [path, query] = to.split('?');
      return (
        path === pathname &&
        query &&
        [...new URLSearchParams(query)].every(([key, value]) => params.get(key) === value)
      );
    }) || items.find(({ to }) => to === pathname);
  const parent = items
    .filter(
      ({ to, activePrefix }) =>
        (activePrefix && pathname.startsWith(activePrefix)) || pathname.startsWith(to + '/'),
    )
    .sort((a, b) => b.to.length - a.to.length)[0];
  const crumbs = [{ title: <Link to="/apps">Apps</Link> }];
  if (app && app.name !== (current?.label || name)) {
    crumbs.push({
      title: app.home && app.home !== pathname ? <Link to={app.home}>{app.name}</Link> : app.name,
    });
  }
  if (!current && parent && parent.to !== app?.home) {
    crumbs.push({ title: <Link to={parent.to}>{parent.label}</Link> });
  }
  crumbs.push({ title: current?.label || name || 'Workspace' });
  return (
    <div className="page-wrapper cm-route-trail">
      <Breadcrumb items={crumbs} />
    </div>
  );
}

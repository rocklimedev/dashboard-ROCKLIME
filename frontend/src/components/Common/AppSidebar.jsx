import useApps from '../../apps/useApps';
import './AppSidebar.styles.css';
import { useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronsLeft } from 'react-feather';
import { UserOutlined, SettingOutlined, ApiOutlined } from './AppIcons.js';
import { useAuth } from '../../context/AuthContext';
import logo from '../../assets/img/logo.png';
import logo_small from '../../assets/img/fav_icon.png';
import { appForPath } from '../../apps/registry';

const LAST_APP = 'cm.app';
const readLast = () => {
  try {
    return sessionStorage.getItem(LAST_APP);
  } catch {
    return null;
  }
};

/** Shared pages keep the sidebar of the app they were opened from. */
export default function AppSidebar({ isSidebarOpen, toggleSidebar, mobile }) {
  const location = useLocation();
  const { auth } = useAuth();
  const personal = location.pathname.startsWith('/u/');
  const userId = auth?.user?.userId;
  const apps = useApps();
  const current = personal
    ? {
        key: 'personal',
        name: 'My account',
        items: userId
          ? [
              { label: 'My profile', to: `/u/${userId}`, icon: <UserOutlined /> },
              { label: 'Account settings', to: `/u/${userId}/settings`, icon: <SettingOutlined /> },
              { label: 'Connectors', to: `/u/${userId}/connectors`, icon: <ApiOutlined /> },
            ]
          : [],
      }
    : appForPath(
        location.pathname,
        apps.filter((app) => !app.locked),
        location.search,
        readLast(),
      );

  const currentKey = current?.key;
  useEffect(() => {
    if (!currentKey || personal) return;
    try {
      sessionStorage.setItem(LAST_APP, currentKey);
    } catch {
      /* private mode */
    }
  }, [currentKey, personal]);

  const here = `${location.pathname}${location.search}`;
  const visibleItems = current?.items || [];
  const dashboard = visibleItems.find((item) => item.dashboard);
  const items = visibleItems.filter((item) => item !== dashboard);
  const itemActive = ({ to, activePrefix }) => {
    if (activePrefix && location.pathname.startsWith(activePrefix)) return true;
    if (to.includes('?')) return here === to;
    // a plain link is active on its page unless a "?tab=" link of the same page matches better
    if (location.pathname !== to) return false;
    return !items.some((i) => i.to.includes('?') && i.to === here);
  };

  return (
    <div
      className={`sidebar cm-app-sidebar d-flex flex-column ${isSidebarOpen ? 'active' : ''}`}
      id="sidebar"
      inert={mobile && !isSidebarOpen}
    >
      <div className={`sidebar-logo ${isSidebarOpen ? 'active' : ''}`}>
        <NavLink to="/" className="logo logo-normal">
          <img src={logo} alt="Chhabra Marble" />
        </NavLink>
        <NavLink to="/" className="logo-small">
          <img src={logo_small} alt="CM" />
        </NavLink>
        <NavLink to="/" className="logo logo-white">
          <img src={logo} alt="Chhabra Marble" />
        </NavLink>
        <button
          type="button"
          id="toggle_btn"
          className={isSidebarOpen ? '' : 'active'}
          aria-label={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-controls="sidebar-menu"
          aria-expanded={isSidebarOpen}
          onClick={() => toggleSidebar(!isSidebarOpen)}
        >
          <ChevronsLeft size={16} />
        </button>
      </div>

      <div className="sidebar-inner slimscroll flex-grow-1 fv2-appsidebar-933b13b3fc">
        {current && (
          <Link
            to={dashboard?.to || current.home}
            className="cm-app-sidebar__app"
            aria-label={current.name}
            title={dashboard ? current.name + ' dashboard' : undefined}
            aria-current={dashboard?.to === location.pathname ? 'page' : undefined}
          >
            <span className="cm-app-sidebar__icon" style={{ background: 'transparent' }}>
              {current.icon}
            </span>
            <span className="cm-app-sidebar__name">{current.name}</span>
          </Link>
        )}
        <div id="sidebar-menu" className="sidebar-menu">
          <ul>
            {items.map((it) => (
              <li key={it.to}>
                {it.section && <div className="cm-app-sidebar__section">{it.section}</div>}
                <Link
                  to={it.to}
                  className={itemActive(it) ? 'active' : ''}
                  aria-label={it.label}
                  title={!isSidebarOpen ? it.label : undefined}
                >
                  {it.icon}
                  <span>{it.label}</span>
                </Link>
              </li>
            ))}
            {!current &&
              apps.map((app) => (
                <li key={app.key}>
                  <Link to={app.home}>
                    <span className="fv2-appsidebar-227a45c3db" style={{ color: app.color }}>
                      {app.icon}
                    </span>
                    <span>{app.name}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

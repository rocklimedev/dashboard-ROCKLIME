import './inventory.css';
import { useLocation, useNavigate } from 'react-router-dom';
import { Tabs } from 'antd';

const INVENTORY_TABS = [
  { key: '/inventory', label: 'Home' },
  { key: '/inventory/receive', label: 'Receive goods' },
  { key: '/inventory/list', label: 'All stock' },
];

const activeTab = (pathname) => {
  const hit = INVENTORY_TABS.find((t) =>
    t.key === '/inventory' ? pathname === '/inventory' : pathname.startsWith(t.key),
  );
  return hit?.key;
};

/**
 * Standard frame for inventory screens: a clear title, one line saying what the screen is for,
 * the main actions on the right, and a tab bar that works on phones too.
 */
export default function InventoryShell({ title, subtitle, actions, showTabs = true, children }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  return (
    <div className="page-wrapper inv-page">
      <div className="content">
        <header className="inv-header">
          <div className="inv-header__text">
            <h1 className="inv-title">{title}</h1>
            {subtitle && <p className="inv-subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="inv-header__actions">{actions}</div>}
        </header>
        {showTabs && (
          <Tabs
            className="inv-tabs"
            activeKey={activeTab(pathname)}
            onChange={(key) => navigate(key)}
            items={INVENTORY_TABS.map((t) => ({ key: t.key, label: t.label }))}
          />
        )}
        {children}
      </div>
    </div>
  );
}

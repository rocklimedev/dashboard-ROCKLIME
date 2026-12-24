import './inventory.css';
export default function InventoryShell({ embedded, ...props }) {
  if (embedded)
    return (
      <section className="inv-page mt-4">
        <InventoryContent {...props} />
      </section>
    );
  return (
    <div className="page-wrapper inv-page">
      <div className="content">
        <InventoryContent {...props} />
      </div>
    </div>
  );
}

function InventoryContent({ title, subtitle, actions, children }) {
  if (!title && !subtitle && !actions) return children;
  return (
    <>
      <header className="inv-header">
        <div className="inv-header__text">
          <h1 className="inv-title">{title}</h1>
          {subtitle && <p className="inv-subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="inv-header__actions">{actions}</div>}
      </header>
      {children}
    </>
  );
}

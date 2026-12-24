import PageHeader from '../../components/Common/PageHeader';

export default function GatePassLayout({ title, subtitle, actions, onAdd, addLabel, children }) {
  return (
    <div className="page-wrapper">
      <div className="content">
        <PageHeader
          title={title}
          subtitle={subtitle}
          extra={actions}
          onAdd={onAdd}
          addLabel={addLabel}
        />
        {children}
      </div>
    </div>
  );
}

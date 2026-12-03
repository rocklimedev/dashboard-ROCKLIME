import PageHeader from '../../components/Common/PageHeader';

export default function GatePassLayout({ title, subtitle, actions, children }) {
  return (
    <div className="page-wrapper">
      <div className="content">
        <PageHeader title={title} subtitle={subtitle} extra={actions} />
        {children}
      </div>
    </div>
  );
}

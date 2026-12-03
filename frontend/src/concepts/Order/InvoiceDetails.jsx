import { Alert, Space } from 'antd';
import { Link, useParams } from 'react-router-dom';
import { useGetInvoiceQuery } from '../../api/invoicesApi';
import PageHeader from '../../components/Common/PageHeader';
import ServerPdfFrame from '../../components/Common/ServerPdfFrame';
import DocumentDealLink from '../CRM/DocumentDealLink';

export default function InvoiceDetails() {
  const { id } = useParams();
  const { currentData, error } = useGetInvoiceQuery(id);
  const invoice = currentData?.invoice;
  return (
    <div className="page-wrapper">
      <div className="content">
        <PageHeader
          title={invoice ? `Invoice ${invoice.invoiceNo}` : 'Invoice'}
          extra={
            <Space wrap>
              {invoice?.orderId && (
                <Link to={`/order/${invoice.orderId}`}>Order {invoice.orderNo}</Link>
              )}
              <DocumentDealLink type="invoice" documentId={id} />
            </Space>
          }
        />
        {error ? (
          <Alert
            type="error"
            showIcon
            message={error.data?.message || 'Could not load the invoice'}
          />
        ) : (
          <ServerPdfFrame
            key={id}
            path={`/invoices/${encodeURIComponent(id)}/pdf`}
            title="Invoice"
          />
        )}
      </div>
    </div>
  );
}

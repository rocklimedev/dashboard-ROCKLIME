import { Select, Space, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  useGetCustomerDealsQuery,
  useGetDocumentDealsQuery,
  useLinkDealDocumentMutation,
} from '../../api/crmApi';
import useCan from '../../utils/useCan';

export default function DocumentDealLink({ type, documentId, customerId }) {
  const can = useCan();
  const enabled = Boolean(documentId) && can('crm', 'view');
  const { currentData, error } = useGetDocumentDealsQuery({ type, documentId }, { skip: !enabled });
  const deals = currentData?.data;
  const canLink =
    deals?.length === 0 &&
    customerId &&
    can('crm', 'edit') &&
    ['quotation', 'order'].includes(type);
  const { currentData: customerDeals, isFetching } = useGetCustomerDealsQuery(customerId, {
    skip: !canLink,
  });
  const [link, { isLoading }] = useLinkDealDocumentMutation();

  if (!enabled) return null;
  if (deals?.length)
    return (
      <Space wrap>
        <Typography.Text type="secondary">Deal</Typography.Text>
        {deals.map(({ id, title }) => (
          <Link key={id} to={`/crm/deals/${encodeURIComponent(id)}`}>
            {title}
          </Link>
        ))}
      </Space>
    );
  if (error && error.status !== 403)
    return <Typography.Text type="secondary">Could not load linked deals</Typography.Text>;
  if (!canLink) return null;
  return (
    <Select
      aria-label="Link to a deal"
      placeholder="Link to a deal"
      popupMatchSelectWidth={false}
      showSearch
      optionFilterProp="label"
      loading={isFetching || isLoading}
      disabled={isLoading}
      notFoundContent="No deals for this customer"
      options={(customerDeals?.data || []).map(({ id, title }) => ({ value: id, label: title }))}
      onChange={(id) => {
        link({ id, type, documentId })
          .unwrap()
          .then(() => toast.success('Deal linked'))
          .catch((e) => toast.error(e.data?.message || 'Could not link the deal'));
      }}
    />
  );
}

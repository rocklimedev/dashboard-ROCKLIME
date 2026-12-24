import { Button } from 'antd';
import { useRef } from 'react';
import { HomeOutlined } from '../Common/AppIcons.js';
import { toast } from 'sonner';
import { useLazyGetQuotationSiteLayoutQuery } from '../../api/quotationApi';

export default function SavedSiteLayoutButton({ customerId, shipTo, disabled, onLoad }) {
  const [getLayout, { isFetching }] = useLazyGetQuotationSiteLayoutQuery();
  const scope = `${customerId}:${shipTo || ''}`;
  const current = useRef();
  current.current = { scope, disabled, onLoad };
  if (!customerId) return null;
  const load = async () => {
    try {
      const { layout } = await getLayout({ customerId, shipTo }).unwrap();
      if (current.current.scope !== scope || current.current.disabled) return;
      if (!layout?.floors?.length) {
        toast.info('No saved floors or rooms for this site');
        return;
      }
      current.current.onLoad(layout.floors);
      toast.success(`Loaded floors and rooms from ${layout.name}`);
    } catch (error) {
      toast.error(error?.data?.message || 'Could not load the saved site layout');
    }
  };
  return (
    <Button icon={<HomeOutlined />} disabled={disabled} loading={isFetching} onClick={load}>
      Use saved floors and rooms
    </Button>
  );
}

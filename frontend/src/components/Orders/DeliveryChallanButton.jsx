import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { Button } from 'antd';
import { DownloadOutlined } from '../Common/AppIcons.js';
import { toast } from 'sonner';
import { API_URL } from '../../store/config';
import { token } from '../Quotation/quotationPdf';
import { orderApi } from '../../api/orderApi';

export default function DeliveryChallanButton({
  dispatchId,
  size,
  compact = false,
  label = 'Delivery Challan',
}) {
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(false);

  const download = async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `${API_URL}/order/dispatch/${encodeURIComponent(dispatchId)}/challan/pdf`,
        { method: 'POST', headers: { Authorization: `Bearer ${token()}` } },
      );
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.message || 'Could not download the delivery challan.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download =
        /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '')?.[1] ||
        'Delivery-Challan.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      dispatch(orderApi.util.invalidateTags(['OrderDispatches']));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      type={compact ? 'text' : 'default'}
      aria-label={label}
      title={compact ? label : undefined}
      size={size}
      icon={<DownloadOutlined />}
      loading={loading}
      onClick={download}
    >
      {!compact && label}
    </Button>
  );
}

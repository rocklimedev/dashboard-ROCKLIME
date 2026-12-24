import { useState } from 'react';
import { Button } from 'antd';
import { toast } from 'sonner';
import { FilePdfOutlined } from '../Common/AppIcons.js';
import { API_URL } from '../../store/config';

export default function DownloadDispatchListButton({ order }) {
  const [generating, setGenerating] = useState(false);

  async function download() {
    setGenerating(true);
    try {
      const token = localStorage.getItem('token') || sessionStorage.getItem('token');
      const response = await fetch(
        `${API_URL}/order/${encodeURIComponent(order.id)}/dispatch-list`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!response.ok || !response.headers.get('content-type')?.includes('application/pdf')) {
        throw new Error(
          (await response.json().catch(() => null))?.message ||
            'Could not generate the dispatch list',
        );
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = `DispatchList-Order-${order.orderNo || order.id}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  }

  return (
    <Button
      icon={<FilePdfOutlined />}
      onClick={download}
      loading={generating}
      disabled={!order?.id}
    >
      Download Dispatch List
    </Button>
  );
}

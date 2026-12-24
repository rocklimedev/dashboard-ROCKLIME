import { Button, message } from 'antd';
import { DownloadOutlined } from '../../components/Common/AppIcons.js';
import { crmApi } from '../../api/crmApi';
export default function Download({ deal, item }) {
  const [download, { isLoading }] = crmApi.useDownloadDealFileMutation();
  if (item.href)
    return (
      <a href={item.href} download target="_blank" rel="noreferrer">
        Open file ↗
      </a>
    );
  return (
    <Button
      size="small"
      loading={isLoading}
      icon={<DownloadOutlined />}
      onClick={async () => {
        try {
          await download({ id: deal, file: item.file, pdfPath: item.pdfPath }).unwrap();
        } catch {
          message.error('Could not download this file. Check your access and try again.');
        }
      }}
    >
      Download
    </Button>
  );
}

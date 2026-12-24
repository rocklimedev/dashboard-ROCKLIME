import { useState } from 'react';
import { Alert, Input, Space } from 'antd';
import { toast } from 'sonner';
import { useUploadProductPrimaryImageMutation } from '../../api/productApi';
import ModalShell from '../Common/ModalShell';

const resyncInstructions =
  'Save the quotation, then reopen it and use RESYNC to apply the catalog image. Save again to keep the resynced image.';

export default function QuotationProductImageModal({
  product,
  onClose,
  showResync = true,
  onUploaded,
}) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [uploadImage, { isLoading }] = useUploadProductPrimaryImageMutation();

  const upload = async () => {
    if (!file) return;
    setError('');
    try {
      await uploadImage({ productId: product.productId, file }).unwrap();
      toast.success(
        'Product image uploaded',
        showResync ? { description: resyncInstructions, duration: 10000 } : undefined,
      );
      onClose();
      onUploaded?.();
    } catch (err) {
      setError(err?.data?.message || 'Could not upload the product image. Try again.');
    }
  };

  return (
    <ModalShell
      open
      title="Upload product image"
      onCancel={onClose}
      onOk={upload}
      okText="Upload image"
      okButtonProps={{ disabled: !file }}
      confirmLoading={isLoading}
    >
      <Space direction="vertical">
        <div>{product.name}</div>
        <Input
          type="file"
          accept=".jpg,.jpeg,.png,.gif,.webp"
          aria-label="Choose product image"
          disabled={isLoading}
          onChange={(event) => {
            const nextFile = event.target.files[0];
            const oversized = nextFile?.size > 5 * 1024 * 1024;
            setFile(oversized ? null : (nextFile ?? null));
            setError(oversized ? 'Image too large. Choose an image up to 5 MB.' : '');
            if (oversized) event.target.value = '';
          }}
        />
        {error && <Alert type="error" showIcon message={error} />}
        {showResync && <Alert type="info" showIcon message={resyncInstructions} />}
      </Space>
    </ModalShell>
  );
}

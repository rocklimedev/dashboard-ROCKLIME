import ModalShell from '../Common/ModalShell';
// components/Brand/BrandFormModal.jsx
import React, { useState, useEffect, useRef } from 'react';
import { Button, Form, Image, Input, Select, Space, Upload } from 'antd';
import { UploadOutlined } from '../Common/AppIcons.js';
import { toast } from 'sonner';
import {
  useCreateBrandMutation,
  useUpdateBrandMutation,
  useSaveBrandParentCategoriesMutation,
} from '../../api/brandsApi';

const BrandFormModal = ({
  visible,
  onCancel,
  editingBrand = null,
  onSuccess,
  parentCategories = [],
  categoriesLoading = false,
  categoriesError = false,
}) => {
  const [form] = Form.useForm();
  const [logoUrl, setLogoUrl] = useState(undefined);
  const [logoFile, setLogoFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [createBrand] = useCreateBrandMutation();
  const [updateBrand] = useUpdateBrandMutation();
  const [saveCategories] = useSaveBrandParentCategoriesMutation();
  const initialized = useRef(null);
  const savedBrandId = useRef(null);
  const [loading, setLoading] = useState(false);

  // Reset form when modal opens/closes or editing changes
  useEffect(() => {
    if (!visible) {
      initialized.current = null;
      savedBrandId.current = null;
      return;
    }
    if (!categoriesLoading && !categoriesError) {
      const key = editingBrand?.id || 'new';
      if (initialized.current === key) return;
      initialized.current = key;
      setLogoUrl(editingBrand?.logo || undefined);
      setLogoFile(null);
      if (editingBrand) {
        form.setFieldsValue({
          brandName: editingBrand.brandName,
          brandSlug: editingBrand.brandSlug,
          parentCategoryIds: parentCategories
            .filter((category) =>
              category.brands?.some((entry) => (entry.brand || entry).id === editingBrand.id),
            )
            .map((category) => category.id),
        });
      } else {
        form.resetFields();
      }
    }
  }, [visible, editingBrand, form, parentCategories, categoriesLoading, categoriesError]);

  useEffect(() => {
    if (!logoFile || !visible) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(logoFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile, visible]);

  const handleSubmit = async (values) => {
    const brandData = {
      ...values,
      ...(logoFile ? { logoFile } : logoUrl === null ? { logo: null } : {}),
    };
    setLoading(true);
    try {
      const brandId = editingBrand?.id || savedBrandId.current;
      let savedBrand;
      if (brandId) {
        const result = await updateBrand({ id: brandId, ...brandData }).unwrap();
        savedBrand = result.brand;
        savedBrandId.current = brandId;
      } else {
        savedBrand = await createBrand(brandData).unwrap();
        savedBrandId.current = savedBrand.id;
      }
      if (!savedBrandId.current)
        throw new Error('Could not identify the saved brand. Refresh the list before retrying.');
      if (savedBrand) {
        setLogoUrl(savedBrand.logo || undefined);
        setLogoFile(null);
      }
      await saveCategories({
        brandId: savedBrandId.current,
        parentCategoryIds: values.parentCategoryIds || [],
      }).unwrap();
      toast.success(
        editingBrand
          ? 'Brand and parent categories updated successfully'
          : 'Brand created with parent categories',
      );
      onSuccess?.();
      onCancel();
    } catch (error) {
      toast.error(
        error?.data?.message ||
          error?.message ||
          'Could not save parent category assignments. Please retry.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      title={editingBrand ? 'Edit Brand' : 'Add New Brand'}
      open={visible}
      onCancel={onCancel}
      onOk={() => form.submit()}
      okText={<>{editingBrand ? 'Update Brand' : 'Create Brand'}</>}
      onCancelButton={onCancel}
      confirmLoading={loading}
      okButtonProps={{ disabled: categoriesLoading || !!categoriesError }}
      destroyOnClose
    >
      <Form form={form} layout="vertical" onFinish={handleSubmit}>
        <Form.Item
          name="brandName"
          label="Brand Name"
          rules={[
            { required: true, message: 'Brand name is required' },
            { max: 100, message: 'Brand name cannot exceed 100 characters' },
          ]}
        >
          <Input placeholder="Enter brand name" />
        </Form.Item>

        <Form.Item
          name="brandSlug"
          label="Brand Slug"
          rules={[
            { required: true, message: 'Slug is required' },
            {
              pattern: /^[a-z0-9-]+$/,
              message: 'Slug can only contain lowercase letters, numbers and hyphens',
            },
          ]}
          help="Example: nike, samsung, cp-fittings"
        >
          <Input placeholder="auto-generated-slug" />
        </Form.Item>
        <Form.Item label="Brand Logo" extra="JPG, PNG, GIF or WebP. Maximum 5 MB.">
          <Space direction="vertical">
            {(previewUrl || logoUrl) && (
              <Image width={100} src={previewUrl || logoUrl} alt="Brand logo" preview={false} />
            )}
            <Space wrap>
              <Upload
                accept=".jpg,.jpeg,.png,.gif,.webp"
                showUploadList={false}
                disabled={loading}
                beforeUpload={(file) => {
                  if (!/\.(jpe?g|png|gif|webp)$/i.test(file.name)) {
                    toast.error('Choose a JPG, PNG, GIF, or WebP image.');
                  } else if (file.size > 5 * 1024 * 1024) {
                    toast.error('Logo must be 5 MB or smaller.');
                  } else {
                    setLogoFile(file);
                  }
                  return Upload.LIST_IGNORE;
                }}
              >
                <Button icon={<UploadOutlined />} disabled={loading}>
                  {logoFile || logoUrl ? 'Replace logo' : 'Upload logo'}
                </Button>
              </Upload>
              {(logoFile || logoUrl) && (
                <Button
                  disabled={loading}
                  onClick={() => {
                    setLogoFile(null);
                    setLogoUrl(null);
                  }}
                >
                  Remove logo
                </Button>
              )}
            </Space>
          </Space>
        </Form.Item>
        <Form.Item
          name="parentCategoryIds"
          label="Parent Categories"
          initialValue={[]}
          help={
            categoriesError
              ? 'Could not load parent categories. Reopen this form after refreshing the list.'
              : 'Select existing categories to include this brand. Remove a selection to detach it.'
          }
          validateStatus={categoriesError ? 'error' : undefined}
        >
          <Select
            mode="multiple"
            showSearch
            optionFilterProp="label"
            allowClear
            loading={categoriesLoading}
            disabled={categoriesLoading || !!categoriesError}
            placeholder="Select parent categories"
            options={parentCategories.map((category) => ({
              value: category.id,
              label: category.name,
            }))}
          />
        </Form.Item>
      </Form>
    </ModalShell>
  );
};

export default BrandFormModal;

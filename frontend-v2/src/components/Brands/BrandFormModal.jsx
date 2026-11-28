import ModalShell from '../Common/ModalShell';
// components/Brand/BrandFormModal.jsx
import React, { useState, useEffect, useRef } from 'react';
import { Form, Image, Input, Select } from 'antd';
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
  const logo = Form.useWatch('logo', form);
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
      if (editingBrand) {
        form.setFieldsValue({
          brandName: editingBrand.brandName,
          brandSlug: editingBrand.brandSlug,
          logo: editingBrand.logo || '',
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

  const handleSubmit = async (values) => {
    values = { ...values, logo: values.logo?.trim() || null };
    setLoading(true);
    try {
      const brandId = editingBrand?.id || savedBrandId.current;
      if (brandId) {
        await updateBrand({ id: brandId, ...values }).unwrap();
        savedBrandId.current = brandId;
      } else {
        const created = await createBrand(values).unwrap();
        savedBrandId.current = created.id;
      }
      if (!savedBrandId.current)
        throw new Error('Could not identify the saved brand. Refresh the list before retrying.');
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
        <Form.Item
          name="logo"
          label="Brand Logo"
          extra="Paste a logo image URL. Clear the field to remove the logo."
          rules={[
            { max: 500, message: 'Logo URL cannot exceed 500 characters' },
            {
              validator: (_, value) =>
                !value?.trim() ||
                /^https?:\/\/\S+$/i.test(value.trim()) ||
                /^\/(?!\/)\S+$/.test(value.trim())
                  ? Promise.resolve()
                  : Promise.reject(
                      new Error(
                        'Enter an HTTP(S) image URL or a local image path starting with /.',
                      ),
                    ),
            },
          ]}
        >
          <Input placeholder="https://example.com/brand-logo.png" allowClear />
        </Form.Item>
        {logo?.trim() && (
          <Form.Item label="Logo preview">
            <Image width={100} src={logo.trim()} alt="Brand logo preview" preview={false} />
          </Form.Item>
        )}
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

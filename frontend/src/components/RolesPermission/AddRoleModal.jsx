import ModalShell from '../Common/ModalShell';
import './AddRoleModal.styles.css';
import React from 'react';
import { Button, Input, Form, Typography } from 'antd';
import { toast } from 'sonner';
import { useCreateRoleMutation, useRenameRoleMutation } from '../../api/rolesApi';

const { Title } = Typography;

const AddRoleModal = ({ show, onClose, onCreated, editingRole, canRename, onDelete }) => {
  const [createRole, { isLoading: creating }] = useCreateRoleMutation();
  const [renameRole, { isLoading: renaming }] = useRenameRoleMutation();
  const [form] = Form.useForm();
  const readOnly = Boolean(editingRole && !canRename);

  const handleSubmit = async ({ roleName }) => {
    if (readOnly) return;
    try {
      if (editingRole) {
        await renameRole({ roleId: editingRole.roleId, roleName: roleName.trim() }).unwrap();
        toast.success('Role updated.');
      } else {
        const role = await createRole({ roleName: roleName.trim() }).unwrap();
        onCreated?.(role);
        toast.success('Role added successfully!');
      }
      form.resetFields();
      onClose();
    } catch (error) {
      toast.error(error.data?.message || 'Unable to save role.');
    }
  };

  const handleCancel = () => {
    form.resetFields();
    onClose();
  };

  return (
    <ModalShell
      open={show}
      onCancel={handleCancel}
      title={
        <Title className="fv2-addrolemodal-cbed51f617" level={4}>
          {editingRole ? (readOnly ? 'Role details' : 'Edit Role') : 'Add New Role'}
        </Title>
      }
      onOk={() => form.submit()}
      okText={editingRole ? 'Save Changes' : 'Add Role'}
      cancelText={readOnly ? 'Close' : 'Cancel'}
      footer={
        editingRole
          ? (_, { CancelBtn, OkBtn }) => (
              <>
                {onDelete && (
                  <Button danger onClick={onDelete} disabled={creating || renaming}>
                    Delete role
                  </Button>
                )}
                <CancelBtn />
                {!readOnly && <OkBtn />}
              </>
            )
          : undefined
      }
      onCancelButton={handleCancel}
      confirmLoading={creating || renaming}
      cancelButtonProps={{ className: 'fv2-addrolemodal-0148e35b6b' }}
      centered
      width={500}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ roleName: editingRole?.roleName || '' }}
        onFinish={handleSubmit}
      >
        <Form.Item
          label="Role Name"
          name="roleName"
          rules={[
            { required: true, message: 'Please enter a role name!' },
            { whitespace: true, message: 'Role name cannot be empty!' },
            { max: 100, message: 'Role name cannot exceed 100 characters.' },
          ]}
        >
          <Input placeholder="Enter role name" size="large" readOnly={readOnly} />
        </Form.Item>
      </Form>
    </ModalShell>
  );
};

export default AddRoleModal;

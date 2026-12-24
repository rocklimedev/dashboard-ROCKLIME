import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Form, Radio, Select, Space, Typography } from 'antd';
import { PlusOutlined } from '../Common/AppIcons.js';
import { toast } from 'sonner';
import { useCreateAddressMutation, useGetAllAddressesQuery } from '../../api/addressApi';
import { useGetCustomerByIdQuery } from '../../api/customerApi';
import { useCreateOrderMutation } from '../../api/orderApi';
import { useGetAllTeamsQuery } from '../../api/teamApi';
import { useGetAllUsersQuery, useGetProfileQuery } from '../../api/userApi';
import AddAddress from '../Address/AddAddressModal';
import ModalShell from '../Common/ModalShell';
import { orderStateFromQuotation } from '../Quotation/convertToOrder';

const SAME_AS_BILLING = 'sameAsBilling';
const addressLabel = (address) =>
  [address.street, address.city, address.state, address.postalCode || address.zip, address.country]
    .filter(Boolean)
    .join(', ');
const addressMatchKey = (address) =>
  addressLabel({ ...address, country: address.country || 'India' })
    .toLowerCase()
    .trim();

export default function QuotationOrderModal({ quotation, onBack, onClose }) {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const submissionInFlight = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [addAddressOpen, setAddAddressOpen] = useState(false);
  const [addressChoice, setAddressChoice] = useState(null);
  const [orderData] = useState(() => orderStateFromQuotation(quotation).quotationData);
  const assignmentType = Form.useWatch('assignmentType', form) ?? 'team';
  const primaryUserId = Form.useWatch('assignedUserId', form);
  const secondaryUserId = Form.useWatch('secondaryUserId', form);
  const customerId = orderData.createdFor;

  const { data: profile, isError: profileError } = useGetProfileQuery();
  const { data: teams, isFetching: loadingTeams } = useGetAllTeamsQuery();
  const { data: users, isFetching: loadingUsers } = useGetAllUsersQuery();
  const { data: customer } = useGetCustomerByIdQuery(customerId, { skip: !customerId });
  const { data: addresses, isFetching: loadingAddresses } = useGetAllAddressesQuery(
    { customerId },
    { skip: !customerId },
  );
  const [createAddress] = useCreateAddressMutation();
  const [createOrder] = useCreateOrderMutation();

  const customerAddresses = (addresses ?? []).filter(
    (address) => address.customerId === customerId,
  );
  const billingAddress = customer?.data?.address;
  const savedBillingAddress =
    customerAddresses.find((address) => address.status === 'BILLING') ??
    (billingAddress &&
      customerAddresses.find(
        (address) => addressMatchKey(address) === addressMatchKey(billingAddress),
      ));
  const canUseBilling = Boolean(
    savedBillingAddress || (billingAddress?.street && billingAddress.city && billingAddress.state),
  );
  const quoteAddress = customerAddresses.find((address) => address.addressId === orderData.shipTo);
  const shipTo = addressChoice ?? quoteAddress?.addressId;
  const addressOptions = [
    ...(canUseBilling ? [{ value: SAME_AS_BILLING, label: 'Same as Billing Address' }] : []),
    ...customerAddresses.map((address) => ({
      value: address.addressId,
      label: addressLabel(address),
    })),
  ];
  if (
    shipTo &&
    shipTo !== SAME_AS_BILLING &&
    !addressOptions.some(({ value }) => value === shipTo)
  ) {
    addressOptions.push({ value: shipTo, label: 'New shipping address' });
  }

  const usersOptions = (users?.users ?? []).map((user) => ({
    value: user.userId,
    label: user.name || user.username || user.userId,
  }));
  const canCreate = Boolean(customerId && profile?.user?.userId && orderData.products.length);

  const submit = async (assignment) => {
    if (submissionInFlight.current || !canCreate) return;
    if (!shipTo) {
      setError('Select a shipping address.');
      return;
    }
    if (
      assignment.assignmentType === 'users' &&
      assignment.assignedUserId === assignment.secondaryUserId
    ) {
      setError('Primary and secondary users must be different.');
      return;
    }

    submissionInFlight.current = true;
    setIsSubmitting(true);
    setError('');

    try {
      let addressId = shipTo;
      if (shipTo === SAME_AS_BILLING) {
        addressId = savedBillingAddress?.addressId;
        if (!addressId) {
          if (!canUseBilling || loadingAddresses) {
            setError('Select an existing shipping address or add a new one.');
            return;
          }
          const result = await createAddress({
            customerId,
            street: billingAddress.street,
            city: billingAddress.city,
            state: billingAddress.state,
            postalCode: billingAddress.postalCode || billingAddress.zip || '',
            country: billingAddress.country || 'India',
            status: 'BILLING',
          }).unwrap();
          addressId = result.data.addressId;
          setAddressChoice(addressId);
        }
      }

      const assignToTeam = assignment.assignmentType === 'team';
      const result = await createOrder({
        ...orderData,
        createdBy: profile.user.userId,
        status: 'PREPARING',
        priority: 'medium',
        assignedTeamId: assignToTeam ? assignment.assignedTeamId : null,
        assignedUserId: assignToTeam ? null : assignment.assignedUserId,
        secondaryUserId: assignToTeam ? null : (assignment.secondaryUserId ?? null),
        shipTo: addressId,
      }).unwrap();

      toast.success(`Order ${result.orderNo} created successfully`);
      onClose();
      navigate('/orders/list');
    } catch (err) {
      setError(err?.data?.message || 'Could not create the order. Try again.');
    } finally {
      submissionInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <ModalShell
        open
        title="Make order"
        onCancel={onClose}
        onOk={() => form.submit()}
        okText="Create order"
        okButtonProps={{ disabled: !canCreate || !shipTo || addAddressOpen }}
        confirmLoading={isSubmitting}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Typography.Text>
            Quotation {quotation.reference_number || quotation.quotationId}
            {' · '}
            {customer?.data?.name || quotation.customer?.name || 'Customer'}
          </Typography.Text>
          {!orderData.products.length && (
            <Alert type="error" showIcon message="This quotation has no products to order." />
          )}
          {!customerId && <Alert type="error" showIcon message="This quotation has no customer." />}
          {profileError && (
            <Alert type="error" showIcon message="Could not load your user profile." />
          )}
          {error && <Alert type="error" showIcon message={error} />}
          <Form
            form={form}
            layout="vertical"
            disabled={isSubmitting}
            initialValues={{ assignmentType: 'team' }}
            onFinish={submit}
          >
            <Form.Item name="assignmentType" label="Assigned to">
              <Radio.Group>
                <Radio value="team">Team</Radio>
                <Radio value="users">Users</Radio>
              </Radio.Group>
            </Form.Item>
            {assignmentType === 'team' ? (
              <Form.Item name="assignedTeamId" label="Team" rules={[{ required: true }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Select team"
                  loading={loadingTeams}
                  options={(teams?.teams ?? []).map((team) => ({
                    value: team.id,
                    label: team.teamName,
                  }))}
                />
              </Form.Item>
            ) : (
              <>
                <Form.Item name="assignedUserId" label="Primary user" rules={[{ required: true }]}>
                  <Select
                    showSearch
                    optionFilterProp="label"
                    placeholder="Select primary user"
                    loading={loadingUsers}
                    options={usersOptions.filter(({ value }) => value !== secondaryUserId)}
                  />
                </Form.Item>
                <Form.Item name="secondaryUserId" label="Secondary user (optional)">
                  <Select
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    placeholder="Select secondary user"
                    disabled={!primaryUserId}
                    loading={loadingUsers}
                    options={usersOptions.filter(({ value }) => value !== primaryUserId)}
                  />
                </Form.Item>
              </>
            )}
            <Form.Item label="Shipping address" required>
              <Space.Compact block>
                <Select
                  aria-label="Shipping address"
                  showSearch
                  optionFilterProp="label"
                  placeholder="Select shipping address"
                  value={shipTo}
                  onChange={setAddressChoice}
                  options={addressOptions}
                  loading={loadingAddresses}
                  style={{ width: '100%' }}
                />
                <Button
                  icon={<PlusOutlined />}
                  aria-label="Add shipping address"
                  onClick={() => setAddAddressOpen(true)}
                  disabled={!customerId}
                />
              </Space.Compact>
            </Form.Item>
          </Form>
          <Button type="link" onClick={onBack} disabled={isSubmitting}>
            Back to quotations
          </Button>
        </Space>
      </ModalShell>
      {addAddressOpen && (
        <AddAddress
          visible
          selectedCustomer={customerId}
          onSave={setAddressChoice}
          onClose={() => setAddAddressOpen(false)}
        />
      )}
    </>
  );
}

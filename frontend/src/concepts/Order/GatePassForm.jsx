import './GatePasses.styles.css';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Spin,
} from 'antd';
import { ArrowLeftOutlined, DeleteOutlined, PlusOutlined } from '../../components/Common/AppIcons.js';
import dayjs from 'dayjs';
import { useGetGatePassQuery, useSaveGatePassMutation } from '../../api/orderApi';
import useCan from '../../utils/useCan';
import GatePassSource from './GatePassSource';
import PageHeader from '../../components/Common/PageHeader';

const listPath = '/orders/gate-passes';
const fields = [
  ['issuedTo', 'Issued to'],
  ['destination', 'Company / site'],
  ['contact', 'Contact'],
  ['reference', 'Reference'],
  ['vehicleNo', 'Vehicle no.'],
  ['driverCarrier', 'Driver / carrier'],
  ['purpose', 'Purpose'],
  ['authorisedBy', 'Authorised by'],
  ['department', 'Department / store'],
  ['receivedBy', 'Received by'],
];
const required = [{ required: true, whitespace: true, message: 'Enter a value' }];
const dateFields = ['timeOut', 'expectedReturn', 'actualReturn'];

function initialValues(pass) {
  return {
    ...Object.fromEntries(fields.map(([key]) => [key, pass[key] ?? ''])),
    ...Object.fromEntries(dateFields.map((key) => [key, pass[key] ? dayjs(pass[key]) : null])),
    type: pass.type,
    remarks: pass.remarks ?? '',
    items: pass.items,
  };
}

function PassEditor({ id, pass, save, isLoading }) {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const type = Form.useWatch('type', form);
  const [error, setError] = useState('');
  const cancelPath = id ? `${listPath}/${id}` : listPath;

  async function submit(values) {
    setError('');
    const body = {
      ...values,
      ...(!id ? { orderId: pass.orderId, dispatchId: pass.id } : {}),
      timeOut: values.timeOut.toISOString(),
      expectedReturn:
        values.type === 'RETURNABLE' ? values.expectedReturn?.toISOString() || null : null,
      actualReturn:
        values.type === 'RETURNABLE' ? values.actualReturn?.toISOString() || null : null,
    };
    try {
      const saved = await save({ id, body }).unwrap();
      navigate(`${listPath}/${id || 'manual-' + saved.id}`, { replace: true });
    } catch (requestError) {
      setError(requestError.data?.message || 'Could not save the gate pass');
    }
  }

  return (
    <Form form={form} layout="vertical" initialValues={initialValues(pass)} onFinish={submit}>
      <Space direction="vertical" size="middle" className="gate-pass-form-sections">
        {error && <Alert type="error" showIcon message={error} />}
        <Card title="Movement details">
          <Row gutter={[16, 0]}>
            <Col xs={24} sm={12} lg={8}>
              <Form.Item name="type" label="Gate pass type" rules={[{ required: true }]}>
                <Select
                  options={[
                    { value: 'NON_RETURNABLE', label: 'Non-returnable' },
                    { value: 'RETURNABLE', label: 'Returnable' },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12} lg={8}>
              <Form.Item name="timeOut" label="Date & time out" rules={[{ required: true }]}>
                <DatePicker showTime format="D MMM YYYY, HH:mm" />
              </Form.Item>
            </Col>
            {fields.map(([key, label]) => (
              <Col xs={24} sm={12} lg={8} key={key}>
                <Form.Item name={key} label={label} rules={key === 'issuedTo' ? required : []}>
                  <Input maxLength={255} />
                </Form.Item>
              </Col>
            ))}
            {type === 'RETURNABLE' && (
              <>
                <Col xs={24} sm={12} lg={8}>
                  <Form.Item name="expectedReturn" label="Expected return" preserve={false}>
                    <DatePicker format="D MMM YYYY" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} lg={8}>
                  <Form.Item name="actualReturn" label="Actual return" preserve={false}>
                    <DatePicker format="D MMM YYYY" />
                  </Form.Item>
                </Col>
              </>
            )}
            <Col span={24}>
              <Form.Item name="remarks" label="Remarks">
                <Input.TextArea rows={3} maxLength={2000} />
              </Form.Item>
            </Col>
          </Row>
        </Card>
        <Card title="Items leaving premises">
          <Form.List
            name="items"
            rules={[
              {
                validator: (_, items) =>
                  items?.length
                    ? Promise.resolve()
                    : Promise.reject(new Error('Add at least one item')),
              },
            ]}
          >
            {(items, { add, remove }, { errors }) => (
              <>
                {items.map(({ key, name }) => (
                  <Row key={key} gutter={[12, 0]} align="middle">
                    <Col xs={24} lg={7}>
                      <Form.Item name={[name, 'name']} label="Item description" rules={required}>
                        <Input maxLength={255} />
                      </Form.Item>
                    </Col>
                    <Col xs={12} lg={4}>
                      <Form.Item name={[name, 'code']} label="Code">
                        <Input maxLength={255} />
                      </Form.Item>
                    </Col>
                    <Col xs={12} lg={3}>
                      <Form.Item
                        name={[name, 'quantity']}
                        label="Qty"
                        rules={[
                          {
                            required: true,
                            type: 'number',
                            min: 0.001,
                            max: 1000000000,
                          },
                        ]}
                      >
                        <InputNumber min={0.001} max={1000000000} />
                      </Form.Item>
                    </Col>
                    <Col xs={12} lg={3}>
                      <Form.Item name={[name, 'unit']} label="Unit" rules={required}>
                        <Input maxLength={255} />
                      </Form.Item>
                    </Col>
                    <Col xs={12} lg={5}>
                      <Form.Item name={[name, 'remarks']} label="Remarks">
                        <Input maxLength={255} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} lg={2}>
                      <Button
                        danger
                        type="text"
                        aria-label={`Remove item ${name + 1}`}
                        icon={<DeleteOutlined />}
                        disabled={items.length === 1}
                        onClick={() => remove(name)}
                      />
                    </Col>
                  </Row>
                ))}
                <Form.ErrorList errors={errors} />
                <Button
                  icon={<PlusOutlined />}
                  onClick={() => add({ unit: 'pcs' })}
                  disabled={items.length >= 200}
                >
                  Add item
                </Button>
              </>
            )}
          </Form.List>
        </Card>
        <div className="gate-pass-actions">
          <Link to={cancelPath}>
            <Button disabled={isLoading}>Cancel</Button>
          </Link>
          <Button type="primary" htmlType="submit" loading={isLoading}>
            Save gate pass
          </Button>
        </div>
      </Space>
    </Form>
  );
}

export default function GatePassForm() {
  const { id } = useParams();
  const can = useCan();
  const [save, { isLoading }] = useSaveGatePassMutation();
  const permitted = can('orders', id ? 'edit' : 'write');
  const {
    currentData: pass,
    isFetching,
    error,
  } = useGetGatePassQuery(id, { skip: !id || !permitted });

  return (
    <div className="page-wrapper">
      <PageHeader
        title={id ? 'Edit gate pass' : 'New gate pass'}
        subtitle={
          id
            ? 'Review movement details and items'
            : 'Select an order and dispatch to prepare a gate pass'
        }
        extra={
          <Link to={listPath}>
            <Button icon={<ArrowLeftOutlined />}>Gate passes</Button>
          </Link>
        }
      />
      <div className="content">
        {!permitted && (
          <Alert type="error" showIcon message="You do not have permission to save gate passes." />
        )}
        {permitted && !pass && isFetching && <Spin />}
        {permitted && error && (
          <Alert
            type="error"
            showIcon
            message={error.data?.message || 'Could not load the gate pass'}
          />
        )}

        {permitted && !id && (
          <GatePassSource saving={isLoading}>
            {(source) => (
              <PassEditor key={source.id} pass={source} save={save} isLoading={isLoading} />
            )}
          </GatePassSource>
        )}
        {permitted && id && pass && (
          <PassEditor key={id} id={id} pass={pass} save={save} isLoading={isLoading} />
        )}
      </div>
    </div>
  );
}

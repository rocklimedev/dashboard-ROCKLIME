import './OrderPaymentsCard.styles.css';
import { Alert, Button, Card, Input, Modal, Space, Table, Tag, Typography } from 'antd';
import { toast } from 'sonner';
import { WalletOutlined } from '../Common/AppIcons.js';
import { useCancelPaymentMutation, useGetOrderPaymentsQuery } from '../../api/paymentsApi';
import { inr } from '../../utils/quotationMath';
import useCan from '../../utils/useCan';
import { modeLabel } from './paymentModes';

const { Text } = Typography;
const fmt = (d) =>
  d
    ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : '—';

/** Billed / paid / due for one order, its payments, and recording a new one. */
export default function OrderPaymentsCard({ orderId, onRecordPayment }) {
  const can = useCan();
  const canEdit = can('orders', 'edit');
  const { data, isFetching } = useGetOrderPaymentsQuery(orderId, {
    skip: !orderId,
    refetchOnMountOrArgChange: true,
  });
  const [cancel] = useCancelPaymentMutation();

  const doCancel = (p) => {
    let reason = '';
    Modal.confirm({
      title: `Cancel payment ${p.receiptNo}?`,
      content: (
        <Input.TextArea
          rows={2}
          placeholder="Reason (e.g. cheque bounced, wrong entry)"
          onChange={(e) => (reason = e.target.value)}
        />
      ),
      okText: 'Cancel payment',
      okButtonProps: { danger: true },
      onOk: async () => {
        if (!reason.trim()) {
          toast.error('A reason is required');
          throw new Error('reason');
        }
        try {
          await cancel({ id: p.id, reason }).unwrap();
          toast.success('Payment cancelled');
        } catch (e) {
          toast.error(e?.data?.message || 'Could not cancel');
        }
      },
    });
  };

  return (
    <Card
      className="section-card fv2-orderpaymentscard-7d37610ab0"

      title={
        <span>
          <WalletOutlined /> Payments
        </span>
      }
      extra={
        onRecordPayment &&
        canEdit &&
        data?.billable &&
        data?.due > 0 && (
          <Button type="primary" size="small" onClick={onRecordPayment}>
            Record payment
          </Button>
        )
      }
    >
      {data && !data.billable ? (
        <Alert type="info" showIcon message="Draft and cancelled orders are not billed." />
      ) : (
        <>
          <Table
            className="erp-list-table"
            size="small"
            scroll={{ x: 'max-content' }}
            rowKey="id"
            loading={isFetching}
            pagination={false}
            dataSource={data?.payments || []}
            locale={{ emptyText: 'No payments recorded yet' }}
            columns={[
              { title: 'Receipt', dataIndex: 'receiptNo' },
              { title: 'Date', dataIndex: 'receivedAt', render: fmt },
              { title: 'Mode', dataIndex: 'mode', render: (m) => modeLabel[m] || m },
              { title: 'Reference', dataIndex: 'reference' },
              {
                title: 'Amount',
                dataIndex: 'amount',
                align: 'right',
                render: (v, r) =>
                  r.status === 'RECEIVED' ? (
                    inr(v)
                  ) : (
                    <Text delete type="secondary">
                      {inr(v)}
                    </Text>
                  ),
              },
              {
                title: '',
                render: (_, r) =>
                  r.status === 'RECEIVED' ? (
                    canEdit && (
                      <Button size="small" type="link" danger onClick={() => doCancel(r)}>
                        Cancel
                      </Button>
                    )
                  ) : (
                    <Space size={4}>
                      <Tag color="red">Cancelled</Tag>
                      <Text className="fv2-orderpaymentscard-b660e2a307" type="secondary">
                        {r.cancelReason}
                      </Text>
                    </Space>
                  ),
              },
            ]}
          />
        </>
      )}
    </Card>
  );
}

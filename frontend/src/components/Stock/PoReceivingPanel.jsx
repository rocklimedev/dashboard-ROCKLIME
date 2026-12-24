import showReservations from '../Stock/showReservations';
import ModalShell from '../Common/ModalShell';
import ServerPdfFrame from '../Common/ServerPdfFrame';
import './PoReceivingPanel.styles.css';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  InputNumber,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { toast } from 'sonner';
import { InboxOutlined } from '../Common/AppIcons.js';
import {
  useGetPurchaseOrderReceiptsQuery,
  useReceivePurchaseOrderMutation,
  useUpdatePurchaseOrderStatusMutation,
} from '../../api/poApi';
import { useGetWarehousesQuery } from '../../api/stockApi';
import useCan from '../../utils/useCan';
import { fmtDateTime, fmtQty } from './stockLabels';

const { Text } = Typography;

const STATUS_HELP = {
  pending: 'Not confirmed yet — nothing counts as incoming.',
  in_negotiation: 'In negotiation — nothing counts as incoming.',
  confirmed: 'Confirmed — quantities count as Incoming stock until received.',
  partial_delivered: 'Part received — the rest still counts as Incoming.',
  delivered: 'Fully received.',
  cancelled: 'Cancelled — nothing incoming.',
};

/** Receive goods against a purchase order (goods receipt / GRN), part quantities allowed. */
export default function PoReceivingPanel({ po, workspace = false }) {
  const can = useCan();
  const id = po?.id;
  const { data, isFetching, error, refetch } = useGetPurchaseOrderReceiptsQuery(id, {
    skip: !id,
    refetchOnMountOrArgChange: true,
  });
  const { data: whData } = useGetWarehousesQuery();
  const warehouses = (whData?.data || []).filter((w) => w.active !== false);
  const [receive, { isLoading }] = useReceivePurchaseOrderMutation();
  const [setStatus, { isLoading: statusLoading }] = useUpdatePurchaseOrderStatusMutation();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState({});
  const [bad, setBad] = useState({});
  const [warehouseId, setWarehouseId] = useState();
  const [notes, setNotes] = useState('');
  const [selectedId, setSelectedId] = useState();
  const receipts = data?.receipts || [];
  const selected = receipts.find((row) => row.id === selectedId) || receipts[0];

  const remaining = data?.remaining || [];
  const due = remaining.filter((r) => r.quantity > 0);
  const canReceive = ['confirmed', 'partial_delivered'].includes(po?.status) && due.length > 0;
  const canEdit = can('purchase_orders', 'edit');

  const openModal = () => {
    setQty(Object.fromEntries(due.map((r) => [r.productId, r.quantity])));
    setBad({});
    setNotes('');
    setOpen(true);
  };
  const submit = async () => {
    const items = due
      .map((r) => ({
        productId: r.productId,
        quantity: Number(qty[r.productId]) || 0,
        damaged: Number(bad[r.productId]) || 0,
      }))
      .filter((i) => i.quantity + i.damaged > 0);
    if (!items.length) return toast.warning('Enter at least one quantity received');
    if (due.some((r) => Number(qty[r.productId] || 0) + Number(bad[r.productId] || 0) > r.quantity))
      return toast.warning('Good and damaged quantities together cannot exceed the quantity due.');
    try {
      const r = await receive({
        id,
        items,
        warehouseId: warehouseId || warehouses[0]?.id,
        notes,
      }).unwrap();
      showReservations(r);
      toast.success(
        `${r.message}${r.ordersFilled ? ` · ${r.ordersFilled} waiting order(s) got stock` : ''}`,
      );
      setOpen(false);
      setSelectedId(r.grn?.id);
      refetch();
    } catch (e) {
      toast.error(e?.data?.message || 'Could not record the receipt');
    }
  };
  const confirm = async () => {
    try {
      await setStatus({ id, status: 'confirmed' }).unwrap();
      toast.success('PO confirmed — quantities now show as incoming stock');
    } catch (e) {
      toast.error(e?.data?.message || 'Could not confirm');
    }
  };

  if (!po) return null;
  return (
    <Card
      className="fv2-poreceivingpanel-47f223c642"

      title={
        <Space>
          <InboxOutlined /> Receiving
          <Tag>{String(po.status || '').replace('_', ' ')}</Tag>
        </Space>
      }
      extra={
        canEdit && (
          <Space>
            {['pending', 'in_negotiation'].includes(po.status) && (
              <Button onClick={confirm} loading={statusLoading}>
                Confirm PO
              </Button>
            )}
            {canReceive && !error && (
              <Button type="primary" onClick={openModal}>
                Receive goods
              </Button>
            )}
          </Space>
        )
      }
    >
      <Text className="fv2-poreceivingpanel-3b15aa531c" type="secondary">
        {STATUS_HELP[po.status] || ''}
      </Text>
      <Table
        size="small"
        rowKey="productId"
        loading={isFetching}
        pagination={false}
        dataSource={remaining}
        columns={[
          { title: 'Product', dataIndex: 'productName' },
          { title: 'Ordered', dataIndex: 'ordered', align: 'right', render: fmtQty },
          { title: 'Received', dataIndex: 'received', align: 'right', render: fmtQty },
          {
            title: 'Still due',
            dataIndex: 'quantity',
            align: 'right',
            render: (v) =>
              v ? <Text strong>{fmtQty(v)}</Text> : <Tag color="green">Complete</Tag>,
          },
        ]}
      />
      {error && (
        <Alert
          type="error"
          message="Could not load receipts"
          action={<Button onClick={refetch}>Retry</Button>}
        />
      )}
      {receipts.length > 0 && (
        <>
          <Text className="fv2-poreceivingpanel-9c9b0a849d" strong>
            Goods receipts{' '}
            {!workspace && <Link to={`/inventory/receive?po=${id}`}>Open GRN workspace</Link>}
          </Text>
          <Table
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={data.receipts}
            columns={[
              {
                title: 'GRN',
                dataIndex: 'grnNo',
                render: (value, row) =>
                  workspace ? (
                    <Button
                      type={selected.id === row.id ? 'primary' : 'link'}
                      onClick={() => setSelectedId(row.id)}
                    >
                      {value}
                    </Button>
                  ) : (
                    value
                  ),
              },
              { title: 'Received', dataIndex: 'receivedAt', render: fmtDateTime },
              {
                title: 'Items',
                dataIndex: 'items',
                render: (items = []) =>
                  items.map((i) => (
                    <div key={i.id}>
                      {i.productName}: {fmtQty(i.quantity)}
                      {i.damaged ? <Text type="danger"> + {fmtQty(i.damaged)} damaged</Text> : null}
                    </div>
                  )),
              },
              { title: 'Notes', dataIndex: 'notes' },
            ]}
          />
        </>
      )}
      {workspace && data && !error && (
        <div style={{ marginTop: 24 }}>
          <Typography.Title level={5}>
            {selected
              ? `Goods receipt note · ${selected.grnNo}`
              : 'No receipts yet · Purchase order preview'}
          </Typography.Title>
          <ServerPdfFrame
            key={selected?.id || 'po'}
            title={selected?.grnNo || po.poNumber}
            path={`/purchase-orders/${id}${selected ? '/receipts/' + selected.id : ''}/pdf`}
            refreshKey={po.updatedAt}
            height="80vh"
          />
        </div>
      )}
      <ModalShell
        open={open}
        title={`Receive goods · ${po.poNumber}`}
        onCancel={() => setOpen(false)}
        onOk={submit}
        okText="Record receipt"
        confirmLoading={isLoading}
        width={720}
      >
        <Alert
          className="fv2-poreceivingpanel-2c97f2babd"
          type="info"
          showIcon

          message="Good pieces go on hand and fill waiting orders first (oldest first). Damaged pieces are kept apart."
        />
        {due.length ? (
          <Table
            size="small"
            rowKey="productId"
            pagination={false}
            dataSource={due}
            columns={[
              { title: 'Product', dataIndex: 'productName' },
              { title: 'Due', dataIndex: 'quantity', align: 'right', render: fmtQty, width: 70 },
              {
                title: 'Received good',
                width: 130,
                render: (_, r) => (
                  <InputNumber
                    min={0}
                    max={r.quantity}
                    precision={0}
                    value={qty[r.productId]}
                    onChange={(v) => setQty((q) => ({ ...q, [r.productId]: v }))}
                  />
                ),
              },
              {
                title: 'Damaged',
                width: 110,
                render: (_, r) => (
                  <InputNumber
                    min={0}
                    max={r.quantity}
                    precision={0}
                    value={bad[r.productId]}
                    onChange={(v) => setBad((q) => ({ ...q, [r.productId]: v }))}
                  />
                ),
              },
            ]}
          />
        ) : (
          <Empty description="Nothing left to receive" />
        )}
        <Space className="fv2-poreceivingpanel-0fe415f423" direction="vertical">
          {warehouses.length > 1 && (
            <Select
              className="fv2-poreceivingpanel-00c3e6ab7f"
              value={warehouseId || warehouses[0]?.id}
              onChange={setWarehouseId}

              options={warehouses.map((w) => ({ value: w.id, label: `Into: ${w.name}` }))}
            />
          )}
          <Input.TextArea
            rows={2}
            placeholder="Notes (vehicle, challan no., remarks)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Space>
      </ModalShell>
    </Card>
  );
}

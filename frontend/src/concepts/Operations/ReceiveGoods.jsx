import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Drawer, Empty, Table, Tag } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useGetReceivablePosQuery } from '../../api/stockApi';
import { useGetPurchaseOrderByIdQuery } from '../../api/poApi';
import PoReceivingPanel from '../../components/Stock/PoReceivingPanel';
import Loader from '../../components/Common/Loader';
import InventoryShell from './InventoryShell';
import './inventory.css';

function PoDrawer({ id, onClose }) {
  const navigate = useNavigate();
  const { data, isFetching } = useGetPurchaseOrderByIdQuery(id, { skip: !id });
  const po = data?.purchaseOrder || data?.data || data;
  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      width="min(820px, 100vw)"
      title={po?.poNumber ? `Receive goods · ${po.poNumber}` : 'Receive goods'}
      extra={po?.id && <Button type="link" onClick={() => navigate(`/po/${po.id}`)}>Open purchase order</Button>}
      destroyOnClose
    >
      {isFetching || !po?.id ? <Loader /> : <PoReceivingPanel po={po} />}
    </Drawer>
  );
}

/** Receive goods: purchase orders still to arrive. Click one to record what has come in. */
export default function ReceiveGoods() {
  const [params, setParams] = useSearchParams();
  const open = params.get('po');
  const { data, isFetching } = useGetReceivablePosQuery();
  const rows = data?.data || [];

  return (
    <InventoryShell
      title="Receive goods"
      subtitle="Choose a purchase order to record what has arrived. Receiving adds the stock and fills orders that are waiting for it."
    >
      <div className="inv-card" style={{ padding: 0, overflow: 'hidden' }}>
        <Table
          rowKey="id"
          loading={isFetching}
          dataSource={rows}
          pagination={false}
          size="middle"
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Nothing on the way. Confirm a purchase order to see it here."
              />
            ),
          }}
          onRow={(r) => ({
            onClick: () => setParams({ po: r.id }),
            style: { cursor: 'pointer' },
          })}
          columns={[
            {
              title: 'Purchase order',
              dataIndex: 'poNumber',
              render: (v) => <strong>{v}</strong>,
            },
            { title: 'Vendor', dataIndex: 'vendor', render: (v) => v || '—' },
            {
              title: 'Expected',
              dataIndex: 'expectDeliveryDate',
              render: (v, r) =>
                v ? (
                  <span style={{ color: r.late ? '#c62828' : undefined, fontWeight: r.late ? 600 : 400 }}>
                    {dayjs(v).format('D MMM YYYY')}
                    {r.late ? ' · late' : ''}
                  </span>
                ) : (
                  <span style={{ color: '#6b7785' }}>No date given</span>
                ),
            },
            {
              title: 'Status',
              dataIndex: 'status',
              render: (s) =>
                s === 'partial_delivered' ? (
                  <Tag color="gold">Part received</Tag>
                ) : (
                  <Tag color="blue">Confirmed</Tag>
                ),
            },
            {
              title: '',
              width: 130,
              render: (_, r) => (
                <Button
                  size="middle"
                  type="primary"
                  icon={<InboxOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    setParams({ po: r.id });
                  }}
                >
                  Receive
                </Button>
              ),
            },
          ]}
        />
      </div>
      <PoDrawer id={open} onClose={() => setParams({})} />
    </InventoryShell>
  );
}

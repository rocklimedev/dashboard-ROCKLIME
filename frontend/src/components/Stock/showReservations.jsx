import { Modal } from 'antd';
import { fmtQty } from './stockLabels';

export default function showReservations(result) {
  if (!result?.reservations?.length) return;
  Modal.info({
    title: 'Stock automatically reserved for orders',
    width: 620,
    okText: 'Got it',
    content: (
      <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
        <p>Waiting orders receive available stock automatically. Totals below cover all godowns.</p>
        {result.reservations.map((row) => (
          <section key={row.productId} className="border-top py-3">
            <strong>{row.name || row.productId}</strong>
            <div>
              Stock change {row.added > 0 ? '+' : ''}
              {fmtQty(row.added)} · Newly reserved {fmtQty(row.newlyReserved)}
            </div>
            <ul className="my-2">
              {row.orders.map((order) => (
                <li key={order.orderId}>
                  Order #{order.orderNo || order.orderId} — {fmtQty(order.quantity)} reserved
                  {order.waiting > 0 && ` · ${fmtQty(order.waiting)} still waiting`}
                </li>
              ))}
            </ul>
            <strong>
              {fmtQty(row.onHand)} on hand − {fmtQty(row.reserved)} reserved ={' '}
              {fmtQty(row.onHand - row.reserved)} available
            </strong>
          </section>
        ))}
      </div>
    ),
  });
}

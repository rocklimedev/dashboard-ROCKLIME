import { Space, Table, Typography } from 'antd';
import { inr } from '../../utils/quotationMath';

export default function OrderProductsTable({ products }) {
  return (
    <Space direction="vertical" size="middle" className="order-products-table">
      <Table
        size="small"
        dataSource={products.map((line, index) => ({ ...line, rowIndex: index }))}
        rowKey="rowIndex"
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: 'No products on this order.' }}
        columns={[
          { title: 'Product', render: (_, line) => line.name || line.productId || line.id },
          { title: 'Code', render: (_, line) => line.companyCode || line.productCode || '—' },
          { title: 'Quantity', dataIndex: 'quantity', align: 'right' },
          {
            title: 'Unit price',
            dataIndex: 'price',
            align: 'right',
            render: (value) => inr(value),
          },
          {
            title: 'Discount',
            align: 'right',
            render: (_, line) => {
              const discount = Number(line.discount) || 0;
              if (!discount) return '—';
              return line.discountType === 'percent' ? `${discount}%` : inr(discount);
            },
          },
          { title: 'Amount', dataIndex: 'total', align: 'right', render: (value) => inr(value) },
        ]}
      />
      <Typography.Text strong>
        Items subtotal {inr(products.reduce((sum, line) => sum + (Number(line.total) || 0), 0))}
      </Typography.Text>
    </Space>
  );
}

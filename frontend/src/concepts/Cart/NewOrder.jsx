import MultipleQuotationCarts from './NewQuotation';

// Order carts keep their own drafts. Only quotation dispatch creates the sales order.
export default function MultipleOrderCarts() {
  return <MultipleQuotationCarts documentType="order" />;
}

import { useState, useEffect } from 'react';
import { Button, Input, Segmented, Spin, Empty } from 'antd';
import { toast } from 'sonner';
import { v4 as uuid } from 'uuid';
import ModalShell from '../Common/ModalShell';
import { useSearchProductsQuery } from '../../api/productApi';
import { useAddProductToCartMutation } from '../../api/cartApi';
import { catalogPrice, productCompanyCode, productImage } from './productSyncHelpers';
import { catalogItem } from './quoteCartEdits';
import { inr, isOptional } from '../../utils/quotationMath';
import { nextSectionPriority } from './shareHelpers';

export default function CartCatalog({
  parent,
  destination,
  target,
  items,
  setItems,
  userId,
  onClose,
  onAdded,
  ready,
}) {
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [type, setType] = useState('addon');
  const [add, { isLoading }] = useAddProductToCartMutation();
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const {
    currentData = [],
    isFetching,
    isError,
  } = useSearchProductsQuery(term, { skip: term.length < 2 });
  const products = Array.isArray(currentData) ? currentData : currentData?.data || [];
  const submit = async (product) => {
    const productId = product.id || product.productId;
    const previous = items.find((i) => i.productId === productId);
    const share = uuid();
    const priority = nextSectionPriority(items, target?.floorId ?? null, target?.roomId ?? null);
    try {
      const { cart } = await add({ userId, productId, quantity: 1 }).unwrap();
      const server = cart.items.find((i) => i.productId === productId);
      if (!server) throw new Error('Cart response missing product');
      const line = catalogItem(previous, server, product, target, parent, type, share, priority);
      setItems((rows) =>
        rows.some((r) => r.productId === productId)
          ? rows.map((r) => (r.productId === productId ? line : r))
          : [...rows, line],
      );
      toast.success(parent ? 'Option added' : 'Added ' + product.name);
      onAdded();
      if (parent) onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Unable to add this product');
    }
  };
  return (
    <ModalShell
      open
      title={parent ? 'Add option for ' + parent.name : 'Add products'}
      onCancel={isLoading ? undefined : onClose}
      closable={!isLoading}
      maskClosable={!isLoading}
      footer={null}
      width={640}
    >
      <div className="quote-catalog">
        {parent ? (
          <Segmented
            value={type}
            onChange={setType}
            options={[
              { label: 'Add-on', value: 'addon' },
              { label: 'Upgrade', value: 'upgrade' },
              { label: 'Variant', value: 'variant' },
            ]}
          />
        ) : (
          <span>
            Adding to{' '}
            <b>
              {target
                ? [target.floorName, target.roomName].filter(Boolean).join(' / ')
                : destination || 'Unassigned'}
            </b>
          </span>
        )}
        <Input
          autoFocus
          allowClear
          aria-label="Search catalogue"
          placeholder="Search catalogue by code or name"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {text.trim().length < 2 ? (
          <span>Enter at least two characters.</span>
        ) : term !== text.trim() || isFetching ? (
          <Spin />
        ) : isError ? (
          <span role="alert">Product search failed.</span>
        ) : !products.length ? (
          <Empty description="No products found" />
        ) : (
          products.map((product) => {
            const id = product.id || product.productId;
            const current = items.find((i) => i.productId === id);
            const blocked = current && (parent || isOptional(current));
            const price = catalogPrice(product);
            return (
              <div className="quote-result" key={id}>
                {productImage(product) && <img src={productImage(product)} alt="" />}
                <div>
                  <strong>{product.name}</strong>
                  <small>
                    {[
                      productCompanyCode(product) || product.product_code,
                      price == null ? '' : inr(price),
                    ]
                      .filter(Boolean)
                      .join(' / ')}
                  </small>
                </div>
                <Button
                  disabled={!ready || !userId || isLoading || !!blocked}
                  onClick={() => submit(product)}
                >
                  {blocked ? 'In cart' : current ? '+1' : 'Add'}
                </Button>
              </div>
            );
          })
        )}
        {!parent && <Button href="/catalogue">Browse full catalogue</Button>}
      </div>
    </ModalShell>
  );
}

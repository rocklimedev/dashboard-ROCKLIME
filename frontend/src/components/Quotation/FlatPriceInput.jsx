import { useEffect, useRef } from 'react';
import { Button, InputNumber, message } from 'antd';
import { useLazyGetProductByIdQuery, useSaveFlatPriceMutation } from '../../api/productApi';

export default function FlatPriceInput({ productId, onChange, value, ...props }) {
  const [load, { data, originalArgs }] = useLazyGetProductByIdQuery();
  const [save] = useSaveFlatPriceMutation();
  const pending = useRef(null);
  const saved = originalArgs === productId ? data?.savedFlatPrice : null;

  function flush() {
    const entry = pending.current;
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.current = null;
    entry.commit();
  }

  useEffect(() => flush, [productId]);

  function change(amount) {
    onChange(amount);
    clearTimeout(pending.current?.timer);
    pending.current = null;
    // Clearing an override affects this line only.
    if (!productId || amount == null) return;
    pending.current = {
      timer: setTimeout(flush, 700),
      commit: () => save({ productId, savedFlatPrice: amount }).unwrap().catch(() => {
        message.warning('Flat price applied to this line only. Could not save it to the product.');
      }),
    };
  }

  return (
    <span>
      <InputNumber
        {...props}
        min={0}
        max={9999999999.99}
        precision={2}
        value={value ?? null}
        onFocus={() => productId && load(productId)}
        onChange={change}
        onBlur={flush}
      />
      {saved != null && (value == null || Number(value) !== Number(saved)) && (
        <Button type="link" size="small" onClick={() => onChange(Number(saved))}>
          Use ₹{Number(saved).toFixed(2)}
        </Button>
      )}
    </span>
  );
}

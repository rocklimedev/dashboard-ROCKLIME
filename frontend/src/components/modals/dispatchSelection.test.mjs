import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import { transformWithOxc } from 'vite';
import { parse } from '@babel/parser';
import { orderDispatchLines, dispatchSelection } from './dispatchSelection.mjs';

const url = (source) => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const api = url(`
export const calls = [];
export let data;
export const setup = value => { data=value; calls.length=0; };
export const useGetOrderStockQuery=()=>({}), useGetAllAddressesQuery=()=>({}), useGetAllUsersQuery=()=>({});
export const useGetOrderDispatchesQuery=()=>({currentData:data}),useGetQuotationDispatchesQuery=useGetOrderDispatchesQuery;
const save = (type) => [payload=>({unwrap:async()=>{calls.push({type,payload});return {dispatch:{id:1}};}}),{}];
export const useCreateQuotationDispatchMutation=()=>save('quote'), useCreateDispatchMutation=()=>save('order');
export const useNavigate=()=> (path,options)=>calls.push({path,options});
export const toast={success(){},error(message){throw Error(message)}};
`);
const imports = {
  react: url('export const useState=x=>[x,()=>{}],useRef=current=>({current}),useMemo=fn=>fn();'),
  antd: url(
    'export const Typography={Text:"text"},Input={Search:"search",TextArea:"textarea"},Radio={Group:"radio"},Button="button",InputNumber="qty",Alert="alert",Space="space",Table="table",Select="select",Card="card",Popconfirm="confirm",Upload="upload",Tag="tag";',
  ),
  '../Common/AppIcons.js': url(
    'export const UploadOutlined="up",FilePdfOutlined="pdf",ReloadOutlined="reload";',
  ),
  '../Common/ModalShell': url('export default "dialog"'),
  '../Address/AddAddressModal': url('export default "address"'),
  'react-router-dom': api,
  sonner: api,
};
let { code } = await transformWithOxc(
  await fs.readFile(new URL('./DispatchModal.jsx', import.meta.url), 'utf8'),
  'DispatchModal.jsx',
  { jsx: { runtime: 'automatic' } },
);
for (const node of parse(code, { sourceType: 'module' }).program.body.reverse()) {
  if (node.type !== 'ImportDeclaration') continue;
  const name = node.source.value;
  const target =
    imports[name] ??
    (name.includes('/api/') ? api : name.endsWith('.css') ? url('') : import.meta.resolve(name));
  code = code.slice(0, node.source.start) + JSON.stringify(target) + code.slice(node.source.end);
}
const { DispatchForm } = await import(url(code));
const { calls, setup } = await import(api);
const children = (node) =>
  Array.isArray(node)
    ? node.flatMap(children)
    : node?.props
      ? [node, ...children(node.props.children)]
      : [];
const products = Array.from({ length: 11 }, (_, i) => ({
  productId: 'p' + i,
  sourceLineKey: 'q' + i,
  quantity: 4,
  remaining: 4,
}));
const order = { id: 'O', products };
const quotation = { quotationId: 'Q', shipTo: 'address', reference_number: 'REF' };
const onClose = () => {};
test('order dispatch sends only remaining products and order documents', async () => {
  setup({ dispatches: [{ items: [{ productId: 'p0', quantity: 3 }] }] });
  const form = DispatchForm({ order, onClose });
  assert.equal(form.props.okText, 'Dispatch all (41)');
  await form.props.onOk();
  const { type, payload } = calls[0];
  assert.equal(type, 'order');
  assert.equal(payload.orderId, 'O');
  assert.deepEqual(JSON.parse(payload.formData.get('items'))[0], { productId: 'p0', quantity: 1 });
  assert.equal(payload.formData.get('makeInvoice'), '1');
  assert.equal(payload.formData.has('orderName'), false);
});
test('quotation partial dispatch carries the draft to the workspace and creates an order only when needed', async () => {
  setup({ lines: products, orders: [] });
  const form = DispatchForm({
    quotation,
    onClose,
    draft: { partial: { q2: 2 }, remarks: 'fragile', orderName: 'Site' },
  });
  children(form)
    .find((node) => node.props.children === 'Go to workspace')
    .props.onClick();
  const { path, options } = calls.shift();
  assert.equal(path, '/orders/dispatch/create?quotationId=Q');
  const page = DispatchForm({ quotation, workspace: true, draft: options.state.dispatchDraft });
  await children(page)
    .find((node) => node.props.children === 'Create order and dispatch (2)')
    .props.onClick();
  assert.equal(calls[0].type, 'quote');
  assert.equal(calls[0].payload.orderName, 'Site');
  assert.equal(calls[0].payload.remarks, 'fragile');
  assert.deepEqual(calls[0].payload.items, [{ productId: 'p2', sourceLineKey: 'q2', quantity: 2 }]);
});
test('full quotation dispatch includes hidden rows, reuses linked orders and respects the ten-line threshold', async () => {
  setup({ lines: products.slice(0, 10), orders: [{ status: 'PARTIALLY_DISPATCHED' }] });
  const form = DispatchForm({ quotation, onClose, draft: { mode: 'full', search: 'p2' } });
  assert.equal(
    children(form).some((node) => node.props.children === 'Go to workspace'),
    false,
  );
  await form.props.onOk();
  assert.equal(calls[0].payload.items.length, 10);
  assert.equal('orderName' in calls[0].payload, false);
});
test('partial order selection caps old quantities, combines repeated products and ignores returns', () => {
  const lines = orderDispatchLines(
    [products[0], products[0]],
    [{ status: 'RETURNED', items: [products[0]] }, { items: [products[0]] }],
    [],
  );
  assert.deepEqual(dispatchSelection(lines, 'partial', { p0: 10 }), { p0: 4 });
});

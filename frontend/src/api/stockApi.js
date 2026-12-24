import { baseApi } from '../store/baseApi';

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : '';
};

// Live stock engine: On hand / Reserved / Available / Incoming / Damaged
export const stockApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Operations app
    getOpsBoard: builder.query({
      query: () => `/stock/ops/board`,
      providesTags: ['Stock', 'ProductInventory', 'Orders', 'OrderDispatches', 'PurchaseOrders'],
    }),
    getReceivablePos: builder.query({
      query: () => '/stock/ops/receivable?includeCompleted=true',
      providesTags: ['PurchaseOrders'],
    }),
    stockEntry: builder.mutation({
      query: ({ countId, ...body }) => ({
        url: `/stock/counts/${encodeURIComponent(countId)}/entries`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (result, error, { countId }) =>
        result ? ['Stock', 'ProductInventory', 'Orders', { type: 'StockCounts', id: countId }] : [],
    }),
    getStockOverview: builder.query({
      query: (params) => `/stock/overview${qs(params)}`,
      providesTags: ['Stock'],
    }),
    getStockAvailability: builder.query({
      query: (productIds) => ({
        url: `/stock/availability`,
        method: 'POST',
        body: { productIds },
      }),
      providesTags: ['Stock'],
      keepUnusedDataFor: 30,
    }),
    getProductStock: builder.query({
      query: (productId) => `/stock/products/${productId}`,
      providesTags: (r, e, id) => [{ type: 'Stock', id }, 'Stock'],
    }),
    getOrderStock: builder.query({
      query: (orderId) => `/stock/orders/${orderId}`,
      providesTags: (r, e, id) => [{ type: 'Stock', id: `order-${id}` }, 'Stock'],
    }),
    resyncOrderStock: builder.mutation({
      query: (orderId) => ({ url: `/stock/orders/${orderId}/resync`, method: 'POST' }),
      invalidatesTags: ['Stock', 'Orders'],
    }),
    getBackorders: builder.query({
      query: () => `/stock/backorders?includeReserved=1`,
      providesTags: ['Stock'],
    }),
    getLedgerDocuments: builder.query({
      query: (params) => '/stock/ledger/documents' + qs(params),
      providesTags: ['Stock'],
    }),
    getStockLedger: builder.query({
      query: (params) => `/stock/ledger${qs(params)}`,
      providesTags: ['Stock'],
    }),
    getStockRegister: builder.query({
      query: (params) => `/stock/register${qs(params)}`,
      providesTags: ['Stock', 'Warehouses', 'OrderDispatches'],
    }),
    adjustStock: builder.mutation({
      query: (body) => ({ url: `/stock/adjust`, method: 'POST', body }),
      invalidatesTags: ['Stock', 'Product', 'ProductInventory'],
    }),
    transferStock: builder.mutation({
      query: (body) => ({ url: `/stock/transfer`, method: 'POST', body }),
      invalidatesTags: ['Stock'],
    }),
    reallocateStock: builder.mutation({
      query: (body) => ({ url: `/stock/reallocate`, method: 'POST', body }),
      invalidatesTags: ['Stock', 'Orders'],
    }),
    getWarehouses: builder.query({
      query: () => `/stock/warehouses`,
      providesTags: ['Warehouses'],
    }),
    saveWarehouse: builder.mutation({
      query: ({ id, ...body }) => ({
        url: id ? `/stock/warehouses/${id}` : `/stock/warehouses`,
        method: id ? 'PUT' : 'POST',
        body,
      }),
      invalidatesTags: ['Warehouses', 'Stock'],
    }),
    getStockCounts: builder.query({
      query: () => `/stock/counts`,
      providesTags: ['StockCounts'],
    }),
    getStockCount: builder.query({
      query: (id) => `/stock/counts/${id}`,
      providesTags: (r, e, id) => [{ type: 'StockCounts', id }],
    }),
    createStockCount: builder.mutation({
      query: (body) => ({ url: `/stock/counts`, method: 'POST', body }),
      invalidatesTags: ['StockCounts'],
    }),
    saveStockCountLines: builder.mutation({
      query: ({ id, lines }) => ({
        url: `/stock/counts/${id}/lines`,
        method: 'PUT',
        body: { lines },
      }),
      invalidatesTags: (r, e, { id }) => (r ? [{ type: 'StockCounts', id }] : []),
    }),
    approveStockCount: builder.mutation({
      query: (id) => ({ url: `/stock/counts/${id}/approve`, method: 'POST' }),
      invalidatesTags: ['StockCounts', 'Stock', 'Product'],
    }),
  }),
});

export const {
  useGetOpsBoardQuery,
  useGetReceivablePosQuery,
  useStockEntryMutation,
  useGetStockOverviewQuery,
  useGetStockAvailabilityQuery,
  useGetProductStockQuery,
  useGetOrderStockQuery,
  useResyncOrderStockMutation,
  useGetBackordersQuery,
  useGetLedgerDocumentsQuery,
  useGetStockLedgerQuery,
  useGetStockRegisterQuery,
  useAdjustStockMutation,
  useTransferStockMutation,
  useReallocateStockMutation,
  useGetWarehousesQuery,
  useSaveWarehouseMutation,
  useGetStockCountsQuery,
  useGetStockCountQuery,
  useCreateStockCountMutation,
  useSaveStockCountLinesMutation,
  useApproveStockCountMutation,
} = stockApi;

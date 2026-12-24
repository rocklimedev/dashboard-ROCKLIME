import { baseApi } from '../store/baseApi';

export const quotationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getQuotationSiteLayout: builder.query({
      query: ({ customerId, shipTo }) => ({
        url: '/quotation/site-layout',
        params: { customerId, ...(shipTo && { shipTo }) },
      }),
      providesTags: ['Quotations'],
    }),
    getAllQuotations: builder.query({
      query: (filters = {}) => {
        const params = new URLSearchParams();

        // Pagination
        params.append('page', filters.page ?? 1);
        params.append('limit', filters.limit ?? 20);

        if (filters.quotationType) params.append('quotationType', filters.quotationType);

        // Search
        if (filters.search?.trim()) {
          params.append('search', filters.search.trim());
        }

        // Customer filter
        if (filters.customerId) {
          params.append('customerId', filters.customerId);
        }

        // Status filter
        if (filters.status) {
          params.append('status', filters.status);
        }

        if (filters.followUpDue) params.append('followUpDue', '1');
        if (filters.mine) params.append('mine', '1');

        // Date range
        if (
          filters.dateRange &&
          Array.isArray(filters.dateRange) &&
          filters.dateRange.length === 2
        ) {
          params.append('startDate', filters.dateRange[0]);
          params.append('endDate', filters.dateRange[1]);
        }

        const queryString = params.toString();
        return queryString ? `/quotation/?${queryString}` : '/quotation/';
      },
      providesTags: ['Quotations'],
    }),

    getQuotationExportSettings: builder.query({
      query: ({ id, version = 'current' }) => ({
        url: `/quotation/${id}/export-settings`,
        params: { version },
      }),
      providesTags: (result, error, { id, version = 'current' }) => [
        { type: 'Quotations', id: `export-settings-${id}-${version}` },
      ],
    }),
    saveQuotationExportSettings: builder.mutation({
      query: ({ id, version = 'current', settings }) => ({
        url: `/quotation/${id}/export-settings`,
        method: 'PUT',
        params: { version },
        body: settings,
      }),
      invalidatesTags: (result, error, { id, version = 'current' }) =>
        error ? [] : [{ type: 'Quotations', id: `export-settings-${id}-${version}` }],
    }),
    getQuotationDispatches: builder.query({
      query: (id) => `/quotation/${id}/dispatches`,
      providesTags: ['OrderDispatches'],
    }),
    createQuotationDispatch: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/quotation/${id}/dispatches`, method: 'POST', body }),
      invalidatesTags: ['OrderDispatches', 'Quotations', 'Orders', 'Stock'],
    }),
    getDispatchDetails: builder.query({
      query: (id) => `/order/dispatch/${id}`,
      providesTags: ['OrderDispatches'],
    }),
    getQuotationById: builder.query({
      query: (id) => `/quotation/${id}`,
      providesTags: (result, error, id) => [{ type: 'Quotations', id }],
    }),

    createQuotation: builder.mutation({
      query: (newQuotation) => ({
        url: '/quotation/add',
        method: 'POST',
        body: newQuotation,
      }),
      invalidatesTags: (result, error, body) =>
        result && body.dealId ? ['Quotations', 'Crm'] : ['Quotations'],
    }),

    updateQuotation: builder.mutation({
      query: ({ id, updatedQuotation }) => ({
        url: `/quotation/${id}`,
        method: 'PUT',
        body: updatedQuotation,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Quotations', id }, 'Quotations'],
    }),

    deleteQuotation: builder.mutation({
      query: (id) => ({
        url: `/quotation/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Quotations'],
    }),

    // ✅ NEW: Clone Quotation
    cloneQuotation: builder.mutation({
      query: (id) => ({
        url: `/quotation/${id}/clone`,
        method: 'POST',
      }),
      invalidatesTags: ['Quotations'], // Refresh list after cloning
    }),

    exportQuotation: builder.mutation({
      query: (id) => ({
        url: `/quotation/export/${id}`,
        method: 'POST',
        headers: {
          Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
        responseHandler: async (response) => response.blob(),
      }),
    }),

    // Versioning Endpoints
    getQuotationVersions: builder.query({
      query: (id) => `/quotation/${id}/versions`,
      providesTags: (result, error, id) => [{ type: 'Quotations', id }, 'Quotations'],
    }),

    restoreQuotationVersion: builder.mutation({
      query: ({ id, version }) => ({
        url: `/quotation/${id}/restore/${version}`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Quotations', id }, 'Quotations'],
    }),

    // Pipeline
    getQuotationPipeline: builder.query({
      query: ({ mine, quotationType } = {}) => {
        const params = new URLSearchParams();
        if (mine) params.set('mine', '1');
        if (quotationType) params.set('quotationType', quotationType);
        return '/quotation/pipeline/summary' + (params.size ? '?' + params : '');
      },
      providesTags: ['Quotations'],
    }),
    updateQuotationStatus: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/quotation/${id}/status`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Quotations', id }, 'Quotations'],
    }),
    getQuotationFollowUps: builder.query({
      query: (id) => `/quotation/${id}/followups`,
      providesTags: (result, error, id) => [{ type: 'Quotations', id: `fu-${id}` }],
    }),
    addQuotationFollowUp: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/quotation/${id}/followups`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Quotations', id: `fu-${id}` },
        { type: 'Quotations', id },
        'Quotations',
      ],
    }),
  }),
});

export const {
  useLazyGetQuotationSiteLayoutQuery,
  useGetQuotationExportSettingsQuery,
  useSaveQuotationExportSettingsMutation,
  useGetQuotationDispatchesQuery,
  useCreateQuotationDispatchMutation,
  useGetDispatchDetailsQuery,
  useGetAllQuotationsQuery,
  useGetQuotationByIdQuery,
  useLazyGetQuotationByIdQuery,
  useCreateQuotationMutation,
  useUpdateQuotationMutation,
  useDeleteQuotationMutation,
  useCloneQuotationMutation, // ← New export
  useExportQuotationMutation,
  useGetQuotationVersionsQuery,
  useRestoreQuotationVersionMutation,
  useGetQuotationPipelineQuery,
  useUpdateQuotationStatusMutation,
  useGetQuotationFollowUpsQuery,
  useAddQuotationFollowUpMutation,
} = quotationApi;

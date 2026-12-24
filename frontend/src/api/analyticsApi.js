import { baseApi } from '../store/baseApi';

export const analyticsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // One app's dashboard: KPI cards and charts for a date range.
    getAppDashboard: builder.query({
      query: ({ appKey, from, to }) =>
        `/analytics/apps/${appKey}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      providesTags: ['Orders', 'Quotations', 'Payments', 'Product', 'Crm'],
    }),
  }),
});

export const { useGetAppDashboardQuery } = analyticsApi;

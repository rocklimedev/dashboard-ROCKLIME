import { baseApi } from '../store/baseApi';

// Company details printed on documents, quotation defaults
export const settingsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listAdminDocumentTypes: builder.query({
      query: () => '/settings/document-types',
      transformResponse: (response) => response.data,
      providesTags: [{ type: 'Settings', id: 'document-types' }],
    }),
    saveDocumentType: builder.mutation({
      query: ({ existingCode, ...body }) => ({
        url: existingCode ? `/settings/document-types/${existingCode}` : '/settings/document-types',
        method: existingCode ? 'PUT' : 'POST',
        body,
      }),
      invalidatesTags: (result, error) =>
        error ? [] : [{ type: 'Settings', id: 'document-types' }, 'Crm'],
    }),
    getSettings: builder.query({
      query: () => `/settings`,
      providesTags: ['Settings'],
    }),
    saveSetting: builder.mutation({
      query: ({ key, ...body }) => ({ url: `/settings/${key}`, method: 'PUT', body }),
      invalidatesTags: ['Settings'],
    }),
  }),
});

export const { useGetSettingsQuery, useSaveSettingMutation } = settingsApi;

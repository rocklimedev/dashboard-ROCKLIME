import { baseApi } from '../store/baseApi';
import { saveBrandCategories } from './saveBrandCategories';
export const brandApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    saveBrandParentCategories: builder.mutation({
      queryFn: (args, _api, _options, baseQuery) => saveBrandCategories(args, baseQuery),
      invalidatesTags: ['BPC', 'BPC_BRANDS', 'BPC_TREE', 'Brands'],
    }),
    getAllBrands: builder.query({
      query: () => '/brands',
      providesTags: ['Brands'], // Tag to allow invalidation
    }),
    getBrandById: builder.query({
      query: (id) => `/brands/${id}`,
      providesTags: ['Brands'], // Tag for specific brand data
    }),
    createBrand: builder.mutation({
      query: (brandData) => ({
        url: '/brands/add',
        method: 'POST',
        body: brandData,
      }),
      invalidatesTags: ['Brands', { type: 'BPC', id: 'LIST' }], // Refresh category memberships too
    }),
    updateBrand: builder.mutation({
      query: ({ id, ...brandData }) => ({
        url: `/brands/${id}`,
        method: 'PUT',
        body: brandData,
      }),
      invalidatesTags: ['Brands', { type: 'BPC', id: 'LIST' }], // Refresh category memberships too
    }),
    deleteBrand: builder.mutation({
      query: (id) => ({
        url: `/brands/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Brands'], // Invalidate to refetch brands
    }),
  }),
});

export const {
  useGetAllBrandsQuery,
  useGetBrandByIdQuery,
  useCreateBrandMutation,
  useSaveBrandParentCategoriesMutation,
  useUpdateBrandMutation,
  useDeleteBrandMutation,
} = brandApi;

import { baseApi } from '../store/baseApi';
import { saveBrandCategories } from './saveBrandCategories';

function brandRequestBody({ logoFile, ...brandData }) {
  if (!logoFile) return brandData;

  const body = new FormData();
  body.append('logo', logoFile);
  for (const field of ['brandName', 'brandSlug']) {
    if (brandData[field] !== undefined) body.append(field, brandData[field]);
  }
  if (brandData.parentCategoryIds !== undefined)
    body.append('parentCategoryIds', JSON.stringify(brandData.parentCategoryIds));
  return body;
}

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
        body: brandRequestBody(brandData),
      }),
      invalidatesTags: ['Brands', { type: 'BPC', id: 'LIST' }], // Refresh category memberships too
    }),
    updateBrand: builder.mutation({
      query: ({ id, ...brandData }) => ({
        url: `/brands/${id}`,
        method: 'PUT',
        body: brandRequestBody(brandData),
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

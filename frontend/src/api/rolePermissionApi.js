import { baseApi } from '../store/baseApi';
export const rolePermissionsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    setModuleAccess: builder.mutation({
      query: ({ roleId, modules, actions }) => ({
        url: `/role-permissions/${roleId}/module-access`,
        method: 'POST',
        body: { modules, actions },
      }),
      invalidatesTags: ['RolePermission', 'Roles'],
    }),
    assignPermissionToRole: builder.mutation({
      query: (data) => ({
        url: '/role-permissions/assign-permission',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: ['RolePermission'],
    }),
    removePermissionFromRole: builder.mutation({
      query: (data) => ({
        url: '/role-permissions/remove-permission',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: ['RolePermission'],
    }),
    getAllRolePermissions: builder.query({
      query: () => '/role-permissions/',
      providesTags: ['RolePermission'],
    }),
    getAllRolePermissionsByRoleId: builder.query({
      query: (roleId) => `/role-permissions/${roleId}/permissions`,
      providesTags: ['RolePermission'],
    }),
    getRolePermissionByRoleIdAndPermissionId: builder.query({
      query: ({ roleId, permissionId }) => `/role-permissions/${roleId}/permission/${permissionId}`,
      providesTags: ['RolePermission'],
    }),
  }),
});

export const {
  useSetModuleAccessMutation,
  useAssignPermissionToRoleMutation,
  useRemovePermissionFromRoleMutation,
  useGetAllRolePermissionsQuery,
  useGetAllRolePermissionsByRoleIdQuery,
  useGetRolePermissionByRoleIdAndPermissionIdQuery,
} = rolePermissionsApi;

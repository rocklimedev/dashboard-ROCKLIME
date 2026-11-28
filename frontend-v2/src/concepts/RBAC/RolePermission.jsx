import './RolePermission.styles.css';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LockOutlined, PlusOutlined, RightOutlined, SafetyOutlined } from '@ant-design/icons';
import { toast } from 'sonner';
import { useGetRolesQuery, useDeleteRoleMutation } from '../../api/rolesApi';
import { useGetAllPermissionsQuery } from '../../api/permissionApi';
import { useSetModuleAccessMutation } from '../../api/rolePermissionApi';
import { useGetAllUsersQuery } from '../../api/userApi';
import { ADMIN_ROLES, APPS } from '../../apps/registry';
import AddRoleModal from '../../components/RolesPermission/AddRoleModal';
import DeleteModal from '../../components/Common/DeleteModal';
import useCan from '../../utils/useCan';

const levels = [
  { label: 'No access', actions: [] },
  {
    label: 'View only',
    actions: ['view', 'export'],
    description: 'View records and export where available.',
  },
  {
    label: 'View & Edit',
    actions: ['view', 'export', 'edit'],
    description: 'View access, plus edit existing records.',
  },
  {
    label: 'Create',
    actions: ['view', 'export', 'edit', 'write'],
    description: 'View & Edit access, plus create records.',
  },
  {
    label: 'Full access (incl. Remove)',
    actions: ['view', 'export', 'edit', 'write', 'delete'],
    description: 'Create access, plus remove records.',
  },
];

const actionLabels = {
  view: 'View',
  export: 'Export',
  edit: 'Edit',
  write: 'Create',
  delete: 'Remove',
};
const extraOwners = {
  address: 'crm',
  customers: 'settings',
  cart: 'quotations',
  vendors: 'purchase',
  brand_parentcategories: 'catalogue',
  parentcategories: 'catalogue',
  keywords: 'catalogue',
  permissions: 'settings',
  teams: 'settings',
};
const moduleNames = {
  brand_parentcategories: 'Brand parent categories',
  parentcategories: 'Parent categories',
  cart: 'Quotation and order cart',
};

function moduleLabel(module) {
  const label = module.replaceAll('_', ' ');
  return moduleNames[module] || label.charAt(0).toUpperCase() + label.slice(1);
}

function permissionGroups(permissions) {
  const groups = [...APPS, { key: 'other', name: 'Other modules' }].map((app) => ({
    ...app,
    modules: [],
  }));
  const modules = new Map();

  for (const { module, api } of permissions) {
    if (!module || !Object.hasOwn(actionLabels, api)) continue;
    if (!modules.has(module)) modules.set(module, { name: module, actions: new Set() });
    modules.get(module).actions.add(api);
  }

  for (const module of modules.values()) {
    const owner =
      groups.find(({ key }) => key === extraOwners[module.name]) ||
      groups.find((app) => app.module === module.name) ||
      groups.find((app) => app.items?.some((item) => item.module === module.name)) ||
      groups.at(-1);
    owner.modules.push(module);
  }

  return groups.filter(({ modules: entries }) => entries.length);
}

function accessLevel(modules, isGranted) {
  const matches = (actions) =>
    modules.every(({ name, actions: available }) =>
      [...available].every((action) => isGranted(name, action) === actions.includes(action)),
    );
  if (matches([])) return '0';
  const index = levels.findLastIndex(({ actions }) => matches(actions));
  return index < 0 ? 'mixed' : String(index);
}

function AccessSelect({ label, modules, isGranted, disabled, onChange }) {
  const value = accessLevel(modules, isGranted);
  return (
    <select
      className="role-workspace-select"
      aria-label={`${label} access level`}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(modules, levels[Number(event.target.value)].actions)}
    >
      {value === 'mixed' && (
        <option value="mixed" disabled>
          Custom access
        </option>
      )}
      {levels.map(({ label: text }, index) => (
        <option key={text} value={index}>
          {text}
        </option>
      ))}
    </select>
  );
}

function PermissionGroup({ group, isGranted, disabled, onChange }) {
  const [expanded, setExpanded] = useState(false);
  const { modules, name } = group;

  return (
    <div className="role-workspace-group">
      <div className="role-workspace-row">
        <button
          type="button"
          className="role-workspace-expand"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <RightOutlined rotate={expanded ? 90 : 0} />
          <span>
            <strong>{name}</strong>
            <small>
              {modules.map(({ name: module }) => moduleLabel(module)).join(', ')} · {modules.length}{' '}
              {modules.length === 1 ? 'module' : 'modules'}
            </small>
          </span>
        </button>
        <AccessSelect {...{ label: name, modules, isGranted, disabled, onChange }} />
      </div>
      {expanded &&
        modules.map((module) => {
          const label = moduleLabel(module.name);
          return (
            <div className="role-workspace-row role-workspace-module" key={module.name}>
              <div>
                <strong>{label}</strong>
                <div
                  className="role-workspace-actions"
                  role="group"
                  aria-label={`${label} permissions`}
                >
                  {Object.entries(actionLabels)
                    .filter(([action]) => module.actions.has(action))
                    .map(([action, text]) => (
                      <label key={action}>
                        <input
                          type="checkbox"
                          checked={isGranted(module.name, action)}
                          disabled={disabled}
                          onChange={(event) =>
                            onChange(
                              [module],
                              [...module.actions].filter((candidate) =>
                                candidate === action
                                  ? event.target.checked
                                  : isGranted(module.name, candidate),
                              ),
                            )
                          }
                        />
                        {text}
                      </label>
                    ))}
                </div>
              </div>
              <AccessSelect {...{ label, modules: [module], isGranted, disabled, onChange }} />
            </div>
          );
        })}
    </div>
  );
}

function roleDescription(role) {
  return (
    role.description ||
    (ADMIN_ROLES.includes(role.roleName) ? 'Administrative role' : 'Custom role')
  );
}

export default function RolePermission() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const can = useCan();
  const canViewPermissions = can('permissions', 'view');
  const { data, isLoading, isError, isFetching, refetch } = useGetRolesQuery();
  const catalogue = useGetAllPermissionsQuery(undefined, { skip: !canViewPermissions });
  const { data: users } = useGetAllUsersQuery(undefined, { skip: !can('users', 'view') });
  const [saveAccess, { isLoading: isSaving }] = useSetModuleAccessMutation();
  const [deleteRole, { isLoading: isDeleting }] = useDeleteRoleMutation();
  const [search, setSearch] = useState('');
  const [addingRole, setAddingRole] = useState(false);
  const [deletingRole, setDeletingRole] = useState(null);

  const roles = Array.isArray(data) ? data : [];
  const filteredRoles = roles.filter(({ roleName }) =>
    roleName.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const selectedId = searchParams.get('role') || id;
  const role = selectedId ? roles.find(({ roleId }) => roleId === selectedId) : roles[0];
  const isSuperAdmin = role?.roleName === 'SUPER_ADMIN';
  const disabled =
    isSaving ||
    isFetching ||
    catalogue.isFetching ||
    catalogue.isError ||
    isError ||
    isSuperAdmin ||
    !can('permissions', 'write');
  const grants = new Set(role?.permissions?.map(({ module, api }) => `${module}:${api}`));
  const isGranted = (module, action) => isSuperAdmin || grants.has(`${module}:${action}`);
  const groups = permissionGroups(catalogue.data?.permissions || []);
  const roleUsers = Array.isArray(users?.users)
    ? users.users.filter(({ roleId }) => roleId === role?.roleId)
    : [];
  const canDelete = !isSuperAdmin && can('roles', 'delete');

  function selectRole(roleId) {
    setSearchParams({ role: roleId });
  }

  async function changeAccess(modules, actions) {
    try {
      await saveAccess({
        roleId: role.roleId,
        modules: modules.map(({ name }) => name),
        actions,
      }).unwrap();
      toast.success('Access updated.');
    } catch (error) {
      toast.error(error.data?.message || 'Unable to update access.');
    }
  }

  async function confirmDelete() {
    try {
      await deleteRole(deletingRole.roleId).unwrap();
      navigate('/roles-permission/list', { replace: true });
      toast.success('Role deleted.');
    } catch (error) {
      toast.error(error.data?.message || 'Unable to delete role.');
    } finally {
      setDeletingRole(null);
    }
  }

  return (
    <div className="page-wrapper">
      <main className="content role-workspace">
        <nav className="role-workspace-crumbs" aria-label="Breadcrumb">
          <Link to="/apps">Home</Link>
          <RightOutlined />
          <Link to="/settings">Admin Console</Link>
          <RightOutlined />
          <span aria-current="page">Roles &amp; permissions</span>
        </nav>
        <header className="role-workspace-title">
          <h1>Roles &amp; permissions</h1>
          {can('roles', 'write') && (
            <button
              type="button"
              className="role-workspace-primary"
              onClick={() => setAddingRole(true)}
            >
              <PlusOutlined /> New role
            </button>
          )}
        </header>
        <div className="role-workspace-grid">
          <aside className="role-workspace-card" aria-label="Roles">
            <header className="role-workspace-card-header">
              <h2>Roles</h2>
              <small>
                {roles.length} {roles.length === 1 ? 'role' : 'roles'}
              </small>
            </header>
            <div className="role-workspace-search">
              <label htmlFor="role-workspace-search">Search roles</label>
              <input
                id="role-workspace-search"
                type="search"
                placeholder="Search roles…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="role-workspace-list">
              {filteredRoles.map((entry) => (
                <button
                  key={entry.roleId}
                  type="button"
                  aria-pressed={role?.roleId === entry.roleId}
                  onClick={() => selectRole(entry.roleId)}
                >
                  <SafetyOutlined className="role-workspace-role-icon" />
                  <span className="role-workspace-role-label">
                    <strong>{entry.roleName}</strong>
                    <small title={roleDescription(entry)}>{roleDescription(entry)}</small>
                  </span>
                </button>
              ))}
              {isLoading && <p role="status">Loading roles…</p>}
              {isError && (
                <p role="alert">
                  Unable to load roles.{' '}
                  <button type="button" onClick={refetch}>
                    Retry
                  </button>
                </p>
              )}
              {!isLoading && !isError && !filteredRoles.length && (
                <p>{search.trim() ? 'No matching roles.' : 'No roles yet.'}</p>
              )}
            </div>
          </aside>
          {selectedId && !role && !isLoading && !isFetching && !isError && (
            <p className="role-workspace-card role-workspace-message" role="status">
              This role is unavailable. Select a role from the list.
            </p>
          )}
          {role && (
            <section className="role-workspace-detail" aria-label={`${role.roleName} permissions`}>
              <div className="role-workspace-card">
                <header className="role-workspace-card-header role-workspace-summary">
                  <div>
                    <h2>{role.roleName}</h2>
                    <small>{roleDescription(role)}</small>
                  </div>
                  {ADMIN_ROLES.includes(role.roleName) && (
                    <span className="role-workspace-badge">
                      <LockOutlined /> Administrator
                    </span>
                  )}
                </header>
                {canViewPermissions && (
                  <div className="role-workspace-legend">
                    {levels.slice(1).map(({ label, description }, index) => (
                      <div key={label}>
                        <span className="role-workspace-badge" data-level={index}>
                          • {index + 1}. {label}
                        </span>
                        <small>{description}</small>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {canViewPermissions && (
                <div
                  className="role-workspace-card"
                  aria-busy={isSaving || isFetching || catalogue.isFetching}
                >
                  <div className="role-workspace-row role-workspace-columns">
                    <span>App / Module</span>
                    <span>Access level</span>
                  </div>
                  {catalogue.isLoading && (
                    <p className="role-workspace-message" role="status">
                      Loading permissions…
                    </p>
                  )}
                  {catalogue.isError && (
                    <p className="role-workspace-message" role="alert">
                      Unable to load permissions.{' '}
                      <button type="button" onClick={catalogue.refetch}>
                        Retry
                      </button>
                    </p>
                  )}
                  {!catalogue.isLoading && !catalogue.isError && !groups.length && (
                    <p className="role-workspace-message">No permission modules available.</p>
                  )}
                  {groups.map((group) => (
                    <PermissionGroup
                      key={group.key}
                      {...{ group, isGranted, disabled, onChange: changeAccess }}
                    />
                  ))}
                </div>
              )}
              {(isSuperAdmin || users?.users || canDelete) && (
                <details className="role-workspace-card role-workspace-management">
                  <summary>Role details</summary>
                  {isSuperAdmin && <p>This role has automatic full access.</p>}
                  {users?.users && (
                    <div>
                      <strong>Assigned users</strong>
                      {roleUsers.length ? (
                        <ul>
                          {roleUsers.map((user) => (
                            <li key={user.userId}>
                              <Link to={`/user/${user.userId}`}>
                                {user.name || user.username || user.email}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p>No users assigned.</p>
                      )}
                    </div>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      className="btn btn-outline-danger btn-sm"
                      onClick={() => setDeletingRole(role)}
                    >
                      Delete role
                    </button>
                  )}
                </details>
              )}
            </section>
          )}
        </div>
        <AddRoleModal
          show={addingRole}
          onClose={() => setAddingRole(false)}
          onCreated={(entry) => {
            selectRole(entry.roleId);
            setSearch('');
          }}
        />
        {deletingRole && (
          <DeleteModal
            item={deletingRole}
            itemType="Role"
            isVisible
            onConfirm={confirmDelete}
            onCancel={() => setDeletingRole(null)}
            isLoading={isDeleting}
          />
        )}
      </main>
    </div>
  );
}

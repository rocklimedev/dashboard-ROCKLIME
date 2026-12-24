import './RolePermission.styles.css';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  EditOutlined,
  LockOutlined,
  PlusOutlined,
  RightOutlined,
  SafetyOutlined,
} from '@ant-design/icons';
import { Avatar, Button, Pagination, Switch } from 'antd';
import { toast } from 'sonner';
import { useGetRolesQuery, useDeleteRoleMutation } from '../../api/rolesApi';
import { useGetAllPermissionsQuery } from '../../api/permissionApi';
import { useSetModuleAccessMutation } from '../../api/rolePermissionApi';
import { useGetUsersByRoleQuery } from '../../api/userApi';
import { ADMIN_ROLES, APPS, DEVELOPER_ROLE } from '../../apps/registry';
import AddRoleModal from '../../components/RolesPermission/AddRoleModal';
import DeleteModal from '../../components/Common/DeleteModal';
import useCan, { useRoles } from '../../utils/useCan';
import { OrganiseApps } from '../Settings/AdminConfiguration';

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
  tasks: 'crm',
  task_boards: 'crm',
  customers: 'settings',
  cart: 'quotations',
  signatures: 'quotations',
  invoices: 'orders',
  vendors: 'settings',
  brand_parentcategories: 'settings',
  parentcategories: 'settings',
  keywords: 'settings',
  product_meta: 'catalogue',
  companies: 'catalogue',
  logging: 'settings',
  attendance: 'settings',
  contact: 'settings',
  permissions: 'settings',
  rolepermissions: 'settings',
  teams: 'settings',
  auth: 'auth',
  notifications: 'notifications',
};
const standaloneGroups = [
  { key: 'auth', name: 'Auth' },
  { key: 'notifications', name: 'Notifications' },
];
const moduleNames = {
  brand_parentcategories: 'Brand parent categories',
  parentcategories: 'Parent categories',
  cart: 'Quotation and order cart',
  rolepermissions: 'Role permissions',
};

function moduleLabel(module) {
  const label = module.replaceAll('_', ' ');
  return moduleNames[module] || label.charAt(0).toUpperCase() + label.slice(1);
}

function permissionGroups(permissions, developer) {
  const groups = [
    ...APPS.filter((app) => !app.developerOnly || developer),
    ...standaloneGroups,
    { key: 'other', name: 'Other modules' },
  ].map((app) => ({
    ...app,
    modules: [],
  }));
  const modules = new Map();

  for (const { module, api } of permissions) {
    if (!module || (module === 'jobs' && !developer) || !Object.hasOwn(actionLabels, api)) continue;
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

function PermissionGroup({ group, isGranted, disabled, onChange, appAccess }) {
  const [expanded, setExpanded] = useState(false);
  const { modules, name } = group;
  const hasAccess = modules.some(({ name, actions }) =>
    [...actions].some((action) => isGranted(name, action)),
  );

  return (
    <div className="role-workspace-group">
      <div className="role-workspace-row">
        <div className="role-workspace-app-header">
          <Switch
            aria-label={'Enable ' + name + ' for the selected role'}
            {...(appAccess || {
              checked: hasAccess,
              disabled:
                disabled || (!hasAccess && !modules.some(({ actions }) => actions.has('view'))),
              onChange: (allowed) => onChange(modules, allowed ? levels[1].actions : []),
            })}
          />
          {modules.length ? (
            <button
              type="button"
              className="role-workspace-expand"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <RightOutlined rotate={expanded ? 90 : 0} />
              <span>
                <strong>{name}</strong>
                <small>{modules.map(({ name: module }) => moduleLabel(module)).join(', ')}</small>
              </span>
            </button>
          ) : (
            <strong>{name}</strong>
          )}
        </div>
        {!!modules.length && (
          <AccessSelect {...{ label: name, modules, isGranted, disabled, onChange }} />
        )}
      </div>
      {expanded &&
        modules.map((module) => {
          const label = moduleLabel(module.name);
          const hasAccess = [...module.actions].some((action) => isGranted(module.name, action));
          return (
            <div className="role-workspace-row role-workspace-module" key={module.name}>
              <div>
                <label className="role-workspace-module-toggle">
                  <input
                    type="checkbox"
                    aria-label={'Allow access to ' + label}
                    checked={hasAccess}
                    disabled={disabled || (!hasAccess && !module.actions.has('view'))}
                    onChange={(event) =>
                      onChange([module], event.target.checked ? levels[1].actions : [])
                    }
                  />
                  <strong>{label}</strong>
                </label>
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

const ASSIGNED_USERS_PAGE_SIZE = 12;
const SYSTEM_ROLES = new Set([...ADMIN_ROLES, 'ACCOUNTS', 'USERS', 'SALES']);

function AssignedUsers({ role, canViewUsers, onManage }) {
  const [page, setPage] = useState(1);
  const { currentData, isFetching, isError, refetch } = useGetUsersByRoleQuery(
    { roleId: role.roleId, page, limit: ASSIGNED_USERS_PAGE_SIZE },
    { skip: !canViewUsers },
  );
  const returnedUsers = currentData?.users ?? [];
  const users = returnedUsers.filter((user) => user.roleId === role.roleId);
  const total =
    currentData?.roleId === role.roleId && users.length === returnedUsers.length
      ? currentData.total
      : undefined;

  return (
    <section className="role-workspace-card" aria-label={canViewUsers ? 'Assigned users' : 'Role'}>
      <header className="role-workspace-card-header role-workspace-summary">
        <div>
          <h2>{canViewUsers ? 'Assigned users' : role.roleName}</h2>
          {total !== undefined && <small>{total} assigned</small>}
        </div>
        {onManage && (
          <Button
            size="small"
            icon={<EditOutlined />}
            aria-label="Manage role"
            title="Manage role"
            onClick={onManage}
          />
        )}
      </header>
      {canViewUsers && (
        <div className="role-workspace-assignees" aria-busy={isFetching}>
          {isError ? (
            <p role="alert">
              Unable to load assigned users.{' '}
              <Button type="link" size="small" onClick={refetch}>
                Retry
              </Button>
            </p>
          ) : isFetching && !currentData ? (
            <p role="status">Loading assigned users…</p>
          ) : users.length ? (
            <ul>
              {users.map((user) => {
                const name = user.name || user.username || user.email || 'User';
                return (
                  <li key={user.userId}>
                    <Link to={`/user/${user.userId}`}>
                      <Avatar src={user.photo_thumbnail || user.avatarUrl}>
                        {name[0].toUpperCase()}
                      </Avatar>
                      <span>{name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : total === undefined && currentData ? (
            <p>No matching users on this page.</p>
          ) : (
            <p>No users assigned.</p>
          )}
          {currentData?.total > ASSIGNED_USERS_PAGE_SIZE && (
            <Pagination
              size="small"
              current={page}
              pageSize={ASSIGNED_USERS_PAGE_SIZE}
              total={currentData.total}
              showSizeChanger={false}
              onChange={setPage}
            />
          )}
        </div>
      )}
    </section>
  );
}

function RoleEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const can = useCan();
  const canViewPermissions = can('permissions', 'view');
  const { data, isLoading, isError, isFetching, refetch } = useGetRolesQuery();
  const catalogue = useGetAllPermissionsQuery(undefined, { skip: !canViewPermissions });
  const [saveAccess, { isLoading: isSaving }] = useSetModuleAccessMutation();
  const [deleteRole, { isLoading: isDeleting }] = useDeleteRoleMutation();
  const [search, setSearch] = useState('');
  const [addingRole, setAddingRole] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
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
  const userRoles = useRoles();
  const admin = userRoles.some((roleName) => ADMIN_ROLES.includes(roleName));
  const developer = userRoles.includes(DEVELOPER_ROLE);
  const groups = permissionGroups(catalogue.data?.permissions || [], developer);
  const canEditRole = can('roles', 'edit') && !SYSTEM_ROLES.has(role?.roleName?.toUpperCase());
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

  function renderPermissions(entries = [], getAppAccess) {
    if (!role || (!canViewPermissions && !entries.length)) return null;
    const entriesByKey = new Map(entries.map((entry) => [entry.key, entry]));
    const appGroups = groups.map((group) => {
      const entry = entriesByKey.get(group.key);
      entriesByKey.delete(group.key);
      return { group: { ...group, name: entry?.name || group.name }, entry };
    });
    for (const entry of entriesByKey.values()) {
      appGroups.push({ group: { key: entry.key, name: entry.name, modules: [] }, entry });
    }
    return (
      <div
        className="role-workspace-card"
        aria-busy={isSaving || isFetching || catalogue.isFetching}
      >
        <div className="role-workspace-row role-workspace-columns">
          <span>App / Module</span>
          {canViewPermissions && <span>Access level</span>}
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
        {!catalogue.isLoading && !catalogue.isError && !appGroups.length && (
          <p className="role-workspace-message">No permission modules available.</p>
        )}
        {appGroups.map(({ group, entry }) => (
          <PermissionGroup
            key={group.key}
            appAccess={entry && getAppAccess(entry)}
            {...{ group, isGranted, disabled, onChange: changeAccess }}
          />
        ))}
      </div>
    );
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
    <>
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
        {(role || admin) && (
          <section className="role-workspace-detail" aria-label="Apps and role permissions">
            {role && (
              <>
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
                {(can('users', 'view') || canEditRole || canDelete) && (
                  <AssignedUsers
                    key={role.roleId}
                    role={role}
                    canViewUsers={can('users', 'view')}
                    onManage={canEditRole || canDelete ? () => setEditingRole(role) : undefined}
                  />
                )}
              </>
            )}
            {admin ? (
              <OrganiseApps
                roleName={role?.roleName}
                roleLoading={isLoading || isFetching || isError}
                renderPermissions={renderPermissions}
              />
            ) : (
              renderPermissions()
            )}
          </section>
        )}
      </div>
      {(addingRole || editingRole) && (
        <AddRoleModal
          key={editingRole?.roleId || 'new'}
          show
          editingRole={editingRole}
          canRename={canEditRole}
          onDelete={
            editingRole && canDelete
              ? () => {
                  setDeletingRole(editingRole);
                  setEditingRole(null);
                }
              : undefined
          }
          onClose={() => {
            setAddingRole(false);
            setEditingRole(null);
          }}
          onCreated={(entry) => {
            selectRole(entry.roleId);
            setSearch('');
          }}
        />
      )}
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
    </>
  );
}

export default function RolePermission() {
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
        <RoleEditor />
      </main>
    </div>
  );
}

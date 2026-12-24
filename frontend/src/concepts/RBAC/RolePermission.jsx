import './RolePermission.styles.css';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  EditOutlined,
  LockOutlined,
  AppstoreOutlined,
  SearchOutlined,
  InfoCircleOutlined,
  TeamOutlined,
  RightOutlined,
  SafetyOutlined,
} from '../../components/Common/AppIcons.js';
import {
  Avatar,
  Button,
  Card,
  Checkbox,
  Input,
  Pagination,
  Popover,
  Select,
  Switch,
  Tag,
} from 'antd';
import PageHeader from '../../components/Common/PageHeader';
import { toast } from 'sonner';
import { useGetRolesQuery, useDeleteRoleMutation } from '../../api/rolesApi';
import { useGetAllPermissionsQuery } from '../../api/permissionApi';
import { useSetModuleAccessMutation } from '../../api/rolePermissionApi';
import { useGetUsersByRoleQuery } from '../../api/userApi';
import { ADMIN_ROLES, APPS, DEVELOPER_ROLE } from '../../apps/registry';
import AddRoleModal from '../../components/RolesPermission/AddRoleModal';
import DeleteModal from '../../components/Common/DeleteModal';
import useCan, { useRoles } from '../../utils/useCan';
import RouteRestrictions from '../Settings/RouteRestrictions';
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
  purchase_orders: 'orders',
  field_guided_sheets: 'orders',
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
    <Select
      className="role-workspace-select"
      aria-label={label + ' access level'}
      value={value}
      disabled={disabled}
      options={[
        ...(value === 'mixed' ? [{ value: 'mixed', label: 'Custom access', disabled: true }] : []),
        ...levels.map((level, index) => ({ value: String(index), label: level.label })),
      ]}
      onChange={(index) => onChange(modules, levels[Number(index)].actions)}
    />
  );
}

function PermissionGroup({ group, isGranted, disabled, onChange, appAccess, routes }) {
  const [expanded, setExpanded] = useState(false);
  const { modules, name } = group;
  const hasAccess = modules.some(({ name, actions }) =>
    [...actions].some((action) => isGranted(name, action)),
  );

  return (
    <div className="role-workspace-group">
      <div className="role-workspace-row">
        <div className="role-workspace-app-header">
          {(appAccess || modules.length > 0) && (
            <Switch
              aria-label={'Enable ' + name + ' for the selected role'}
              {...(appAccess || {
                checked: hasAccess,
                disabled:
                  disabled || (!hasAccess && !modules.some(({ actions }) => actions.has('view'))),
                onChange: (allowed) => onChange(modules, allowed ? levels[1].actions : []),
              })}
            />
          )}
          <span className="role-workspace-app-icon" aria-hidden="true">
            {group.icon || <AppstoreOutlined />}
          </span>
          {modules.length || routes ? (
            <button
              type="button"
              className="role-workspace-expand"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <span>
                <strong>{name}</strong>
                <small>
                  {[
                    modules.length
                      ? modules.length + (modules.length === 1 ? ' module' : ' modules')
                      : null,
                    routes &&
                      routes.pages.length + (routes.pages.length === 1 ? ' page' : ' pages'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <RightOutlined rotate={expanded ? 90 : 0} />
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
                <Checkbox
                  className="role-workspace-module-toggle"
                  aria-label={'Allow access to ' + label}
                  checked={hasAccess}
                  disabled={disabled || (!hasAccess && !module.actions.has('view'))}
                  onChange={(event) =>
                    onChange([module], event.target.checked ? levels[1].actions : [])
                  }
                >
                  <strong>{label}</strong>
                </Checkbox>
                <div
                  className="role-workspace-actions"
                  role="group"
                  aria-label={`${label} permissions`}
                >
                  {Object.entries(actionLabels)
                    .filter(([action]) => module.actions.has(action))
                    .map(([action, text]) => (
                      <Checkbox
                        key={action}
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
                      >
                        {text}
                      </Checkbox>
                    ))}
                </div>
              </div>
              <AccessSelect {...{ label, modules: [module], isGranted, disabled, onChange }} />
            </div>
          );
        })}
      {expanded && routes && <RouteRestrictions {...routes} />}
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

function AssignedUsers({ role, canViewUsers }) {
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
    <section className="role-workspace-members" aria-label="Assigned users">
      <div className="role-workspace-member-title">
        <TeamOutlined /> Assigned users {total !== undefined && <Tag>{total}</Tag>}
      </div>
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
                      <Avatar size={26} src={user.photo_thumbnail || user.avatarUrl}>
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
  const [appSearch, setAppSearch] = useState('');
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

  function renderPermissions(entries = [], getAppAccess, routeAccess, saveApps) {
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
    if (routeAccess?.groups.has('shared-pages')) {
      appGroups.push({ group: { key: 'shared-pages', name: 'Shared pages', modules: [] } });
    }
    const term = appSearch.trim().toLowerCase();
    const visibleGroups = appGroups.filter(
      ({ group }) =>
        !term ||
        [
          group.name,
          ...group.modules.map((m) => moduleLabel(m.name)),
          ...(routeAccess?.groups.get(group.key) || []).map((page) => page.name + ' ' + page.path),
        ].some((text) => text?.toLowerCase().includes(term)),
    );
    return (
      <Card
        className="role-workspace-permissions"
        styles={{ body: { padding: 0 } }}
        aria-busy={isSaving || isFetching || catalogue.isFetching}
      >
        <div className="role-workspace-toolbar">
          <div>
            <h2>App permissions</h2>
            <small>
              {saveApps
                ? 'Save app switches separately. Module and page changes save automatically.'
                : 'Permission changes save automatically.'}
            </small>
          </div>
          <div className="role-workspace-tools">
            <Input
              allowClear
              placeholder="Search apps or modules"
              prefix={<SearchOutlined />}
              aria-label="Search apps or modules"
              value={appSearch}
              onChange={(e) => setAppSearch(e.target.value)}
            />
            {saveApps}
          </div>
        </div>
        <div className="role-workspace-row role-workspace-columns">
          <span>App / module</span>
          {canViewPermissions && (
            <span>
              Access level{' '}
              <Popover
                trigger="click"
                placement="bottomRight"
                title="Access levels"
                content={
                  <div className="role-workspace-guide">
                    {levels.slice(1).map((level) => (
                      <div key={level.label}>
                        <strong>{level.label}</strong>
                        <div>{level.description}</div>
                      </div>
                    ))}
                  </div>
                }
              >
                <Button
                  size="small"
                  type="text"
                  aria-label="Explain access levels"
                  icon={<InfoCircleOutlined />}
                />
              </Popover>
            </span>
          )}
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
        {!catalogue.isLoading && !catalogue.isError && !visibleGroups.length && (
          <p className="role-workspace-message">
            {term ? 'No matching apps or modules.' : 'No permission modules available.'}
          </p>
        )}
        {visibleGroups.map(({ group, entry }) => (
          <PermissionGroup
            key={group.key}
            appAccess={entry && getAppAccess(entry)}
            routes={
              routeAccess?.groups.has(group.key)
                ? { ...routeAccess, pages: routeAccess.groups.get(group.key) }
                : null
            }
            {...{ group, isGranted, disabled, onChange: changeAccess }}
          />
        ))}
      </Card>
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
      <PageHeader
        title="Roles & permissions"
        subtitle="Manage who can open apps, view records and make changes"
        onAdd={can('roles', 'write') ? () => setAddingRole(true) : undefined}
        addLabel="+ New role"
      />
      <div className="role-workspace-grid">
        <aside aria-label="Roles">
          <Card title="Roles" extra={<Tag>{roles.length}</Tag>} styles={{ body: { padding: 0 } }}>
            <div className="role-workspace-search">
              <Input
                allowClear
                prefix={<SearchOutlined />}
                aria-label="Search roles"
                placeholder="Search roles"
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
                  <span className="role-workspace-role-icon">
                    {ADMIN_ROLES.includes(entry.roleName) ? <LockOutlined /> : <SafetyOutlined />}
                  </span>
                  <span className="role-workspace-role-label">
                    <strong>{entry.roleName}</strong>
                    <small title={roleDescription(entry)}>{roleDescription(entry)}</small>
                  </span>
                  {role?.roleId === entry.roleId && <RightOutlined />}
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
          </Card>
        </aside>
        {selectedId && !role && !isLoading && !isFetching && !isError && (
          <p className="role-workspace-card role-workspace-message" role="status">
            This role is unavailable. Select a role from the list.
          </p>
        )}
        {(role || admin) && (
          <section className="role-workspace-detail" aria-label="Apps and role permissions">
            {role && (
              <Card className="role-workspace-profile" styles={{ body: { padding: 0 } }}>
                <header className="role-workspace-summary">
                  <div className="role-workspace-identity">
                    <span className="role-workspace-role-icon">
                      <SafetyOutlined />
                    </span>
                    <div>
                      <h2>
                        {role.roleName}{' '}
                        {ADMIN_ROLES.includes(role.roleName) && (
                          <Tag icon={<LockOutlined />}>Administrator</Tag>
                        )}
                      </h2>
                      <small>{roleDescription(role)}</small>
                    </div>
                  </div>
                  {(canEditRole || canDelete) && (
                    <Button icon={<EditOutlined />} onClick={() => setEditingRole(role)}>
                      Manage role
                    </Button>
                  )}
                </header>
                {can('users', 'view') && (
                  <AssignedUsers key={role.roleId} role={role} canViewUsers />
                )}
              </Card>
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
        <RoleEditor />
      </main>
    </div>
  );
}

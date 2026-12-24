import { Checkbox } from 'antd';
import { ADMIN_ROLES } from '../../apps/registry';

export default function RouteRestrictions({ pages, roleName, rules, disabled, onChange }) {
  const protectedRole = ADMIN_ROLES.includes(roleName);
  const blocked = new Set(
    rules.filter((rule) => rule.lockedRoles.includes(roleName)).map((rule) => rule.path),
  );
  return (
    <section className="role-workspace-routes">
      <strong>Page restrictions</strong>
      <p>
        {protectedRole
          ? 'Administrative roles are exempt from page restrictions.'
          : 'Check a route to block it for ' +
            roleName +
            '. Uncheck it to restore normal permissions. Changes save automatically.'}
      </p>
      <div className="role-workspace-route-list">
        {pages.map(({ path, name }) => {
          const checked = !protectedRole && blocked.has(path);
          const parentBlocked = path.includes('?') && blocked.has(path.split('?')[0]);
          return (
            <Checkbox
              key={path}
              className={checked ? 'is-blocked' : undefined}
              checked={checked}
              disabled={disabled || protectedRole}
              onChange={(event) => onChange(path, event.target.checked)}
            >
              <span>
                <strong>{name}</strong>
                <code>{path}</code>
                {!protectedRole && parentBlocked && !checked && (
                  <small>Blocked by the page restriction</small>
                )}
              </span>
            </Checkbox>
          );
        })}
      </div>
    </section>
  );
}

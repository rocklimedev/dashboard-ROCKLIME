import { Button, Dropdown } from 'antd';
import { MoreOutlined } from './AppIcons.js';

export default function RecordActions({ items, onClick, label = 'More actions', size = 'small' }) {
  const actions = items.filter((item) => item && item.type !== 'divider');
  if (!actions.length) return null;
  if (actions.length === 1) {
    const item = actions[0];
    if (!item.onClick && !onClick) return item.label;
    return (
      <Button
        size={size}
        type="text"
        danger={item.danger}
        disabled={item.disabled}
        icon={item.icon}
        title={item.label}
        aria-label={item.label}
        onClick={(domEvent) => (item.onClick || onClick)({ key: item.key, domEvent })}
      >
        {!item.icon && item.label}
      </Button>
    );
  }
  return (
    <Dropdown
      menu={{ items: items.filter(Boolean), onClick }}
      trigger={['click']}
      placement="bottomRight"
    >
      <Button type="text" size={size} icon={<MoreOutlined />} aria-label={label} />
    </Dropdown>
  );
}

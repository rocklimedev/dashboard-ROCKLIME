// React events from portaled menus can bubble through the table row.
export function recordProps(open) {
  if (!open) return {};
  return {
    tabIndex: 0,
    'data-open-record': true,
    onClick(event) {
      const { target, currentTarget } = event;
      if (event.defaultPrevented || !currentTarget.contains(target)) return;
      if (
        target.closest(
          'a, button, input, select, textarea, label, summary, [contenteditable], [role="button"], [role="checkbox"], [role="switch"], [data-record-control], .ant-dropdown-trigger, .ant-select, .ant-picker, .ant-image, .ant-checkbox-wrapper, .ant-table-row-expand-icon, .pointer, .due-date-link',
        )
      )
        return;
      if (window.getSelection()?.toString()) return;
      open();
    },
    onKeyDown(event) {
      if (event.target !== event.currentTarget || event.repeat || event.defaultPrevented) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    },
  };
}

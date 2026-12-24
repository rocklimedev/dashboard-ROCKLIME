export const rows = (response, key) => {
  const result = response?.[key] || response?.data?.[key] || response?.data || [];
  return Array.isArray(result) ? result : [];
};
export const chatId = (chat) => String(chat.chat_id || chat.id || '');
export const chatName = (chat) => chat.name || chat.title || chat.display_name || 'Conversation';
export const preview = (chat) =>
  chat.last_message_info?.text ||
  chat.last_message?.content?.text ||
  chat.description ||
  'Tap to open conversation';
export const unread = (chat) => Number(chat.unread_count || chat.unread_message_count || 0);
const address = (value) =>
  String(value || '')
    .trim()
    .toLowerCase();
const personId = (person) => person?.zuid ?? person?.user_id ?? person?.id;

export function cliqViewer(people, email) {
  const person =
    people.find((p) => p.is_self === true) ||
    people.find((p) => address(email) && address(p.email_id || p.email) === address(email));
  return { id: personId(person), email: address(person?.email_id || person?.email || email) };
}

export function isOutgoing(message, viewer) {
  const sender = message.sender || message.from;
  const own = message.is_mine ?? message.is_self ?? message.is_sender ?? sender?.is_self;
  if (typeof own === 'boolean') return own;
  const id = personId(sender) ?? message.sender_id;
  if (id != null && viewer.id != null) return String(id) === String(viewer.id);
  return (
    !!viewer.email &&
    address(sender?.email_id || sender?.email || message.sender_email) === viewer.email
  );
}
export const initials = (name) =>
  String(name)
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

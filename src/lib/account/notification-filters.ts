import type { InboxItem, NotificationKind } from './notification-inbox';

export type ReadFilter = 'all' | 'unread' | 'read';
export type KindFilter = 'all' | NotificationKind;

export function filterNotifications(items: InboxItem[], read: ReadFilter, kind: KindFilter): InboxItem[] {
  return items.filter(item =>
    (read === 'all' || (read === 'read' ? item.readAt !== null : item.readAt === null)) &&
    (kind === 'all' || item.kind === kind)
  );
}

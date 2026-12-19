export type NotificationKind = 'investment.payment.reconciled' | 'investment.payout.confirmed';
export type InboxItem = { id: string; kind: NotificationKind; createdAt: string; readAt: string | null };
export type NotificationInbox = { ownerId: string; unread: number; items: InboxItem[] };

export const notificationCopy: Record<NotificationKind, { title: string; detail: string }> = {
  'investment.payment.reconciled': { title: 'Pago conciliado', detail: 'Tu pago de inversión quedó registrado.' },
  'investment.payout.confirmed': { title: 'Retiro confirmado', detail: 'El sistema financiero confirmó el pago de tu retiro.' },
};

export function isNotificationInbox(value: unknown, owner: string): value is NotificationInbox {
  if (!value || typeof value !== 'object') return false;
  const data = value as NotificationInbox;
  const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
  return data.ownerId === owner && Number.isSafeInteger(data.unread) && data.unread >= 0 &&
    Array.isArray(data.items) && data.items.length <= 50 && data.items.every(item =>
      item && typeof item.id === 'string' && /^[0-9a-f-]{36}$/i.test(item.id) &&
      Object.hasOwn(notificationCopy, item.kind) && date(item.createdAt) &&
      (item.readAt === null || date(item.readAt)));
}

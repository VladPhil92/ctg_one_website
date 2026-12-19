export const notificationKinds = [
  'PENDING_BANK_VERIFICATION', 'PAYMENT_VERIFIED', 'ALLOCATED', 'REJECTED', 'CANCELLED', 'EXPIRED',
] as const;
export type NotificationKind = typeof notificationKinds[number];
export type InboxNotification = { id: string; order_id: string; kind: NotificationKind; created_at: string; read_at: string | null };

export const notificationCopy: Record<NotificationKind, { title: string; detail: string }> = {
  PENDING_BANK_VERIFICATION: { title: 'Pago en revisión', detail: 'El comprobante de tu pedido está pendiente de verificación.' },
  PAYMENT_VERIFIED: { title: 'Pago verificado', detail: 'El pago de tu pedido figura como verificado.' },
  ALLOCATED: { title: 'Inversión asignada', detail: 'Tu pedido figura como asignado. Consulta el portafolio para ver su estado.' },
  REJECTED: { title: 'Pedido rechazado', detail: 'Tu pedido figura como rechazado. Consulta sus detalles.' },
  CANCELLED: { title: 'Pedido cancelado', detail: 'Tu pedido figura como cancelado.' },
  EXPIRED: { title: 'Pedido vencido', detail: 'El plazo de tu pedido ha vencido.' },
};
export function isNotificationKind(value: unknown): value is NotificationKind {
  return typeof value === 'string' && (notificationKinds as readonly string[]).includes(value);
}
export function isInboxNotification(value: unknown): value is InboxNotification {
  if (!value || typeof value !== 'object') return false;
  const n = value as InboxNotification;
  const uuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  return uuid(n.id) && uuid(n.order_id) && isNotificationKind(n.kind) &&
    typeof n.created_at === 'string' && Number.isFinite(Date.parse(n.created_at)) &&
    (n.read_at === null || (typeof n.read_at === 'string' && Number.isFinite(Date.parse(n.read_at))));
}

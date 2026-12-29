// Centro de actividad: vista de solo lectura que reúne, por usuario, lo que ya existe en el sistema
// (avisos de solicitudes y mutuos, notificaciones, depósitos, movimientos y recordatorio de documento).
// No crea estado nuevo: nada aquí mueve dinero ni cambia permisos.
import type { StatusNotice } from '@/lib/investment/status-notices';
import type { DashboardFinancialActivity } from '@/lib/account/financial-snapshot';
import type { TopupClaim } from '@/lib/account/topup-claims';
import { topupStateCopy } from '@/lib/account/topup-claims';
import { notificationCopy, type InboxItem } from '@/lib/account/notification-inbox';
import { offeringLabel } from '@/lib/transparency/model';

export const ACTIVITY_AREAS = ['money', 'invest', 'portfolio', 'identity'] as const;
export type ActivityArea = typeof ACTIVITY_AREAS[number];
export const ACTIVITY_AREA_LABEL: Record<ActivityArea, string> = {
  money: 'Mi dinero', invest: 'Inversión', portfolio: 'Portafolio', identity: 'Mi cuenta',
};
export const ACTIVITY_LIMIT = 40;

/** Área pedida por un enlace (p. ej. el de un correo de avisos). Solo acepta áreas conocidas; cualquier otra cosa se ignora. */
export function parseActivityAreaParam(value: unknown): ActivityArea | null {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === 'string' && (ACTIVITY_AREAS as readonly string[]).includes(v) ? v as ActivityArea : null;
}

export type ActivityEvent = {
  id: string;
  area: ActivityArea;
  tone: 'progress' | 'success' | 'info' | 'attention';
  title: string;
  detail: string;
  at: string;
  href: string;
  /** Pendiente de acción del usuario: cuenta en la campana hasta que se resuelva, no por "visto". */
  pending?: boolean;
};
export type ActivityFeed = { ownerId: string; asOf: string; events: ActivityEvent[]; partial: boolean };

/** Centavos enteros -> "COP 1.234.567" (sin coma flotante; descarta fracciones de peso). */
export function formatActivityAmount(cents: number, currency: string): string {
  const units = Math.trunc(cents / 100);
  return `${currency} ${units.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

export const eventsFromStatusNotices = (notices: readonly StatusNotice[]): ActivityEvent[] => notices.map(n => ({
  id: `notice:${n.id}`, area: n.source === 'pisao' ? 'portfolio' : 'invest', tone: n.tone, title: n.title, detail: n.detail, at: n.at, href: n.href,
}));

export const eventsFromInbox = (items: readonly InboxItem[]): ActivityEvent[] => items.map(i => ({
  id: `inbox:${i.id}`, area: i.kind === 'investment.payout.confirmed' ? 'money' : 'invest', tone: 'success',
  title: notificationCopy[i.kind].title, detail: notificationCopy[i.kind].detail, at: i.createdAt, href: '/dashboard/notificaciones',
}));

export const eventsFromTopups = (claims: readonly TopupClaim[]): ActivityEvent[] => claims.map(c => {
  const copy = topupStateCopy(c.state);
  return {
    id: `topup:${c.id}:${c.state}`, area: 'money' as const,
    tone: c.state === 'reconciled' ? 'success' as const : c.state === 'rejected' ? 'info' as const : 'progress' as const,
    title: `Solicitud de depósito ${copy.label.toLowerCase()}`,
    detail: `${formatActivityAmount(c.amountCents, 'COP')}. ${copy.detail}`,
    at: c.resolvedAt ?? c.createdAt, href: '/dashboard/depositos',
  };
});

export const eventsFromFinancialHistory = (items: readonly DashboardFinancialActivity[], limit = 10): ActivityEvent[] =>
  items.slice(0, limit).map(i => ({
    id: `move:${i.id}`, area: i.category === 'wallet' ? 'money' as const : 'invest' as const, tone: 'info' as const, title: i.title,
    detail: `${i.direction === 'credit' ? 'Entrada' : i.direction === 'debit' ? 'Salida' : 'Compromiso'} de ${formatActivityAmount(i.amountCents, i.currency)}.`,
    at: i.date, href: i.category === 'wallet' ? '/dashboard/historial' : '/dashboard/portafolio',
  }));

export type SharePurchaseActivityRow = { id: string; offering_id: string; status: string; expires_at: string | null; updated_at: string | null; created_at: string };

/**
 * Participaciones en utilidades del usuario. Sin montos ni porcentajes: solo el estado y qué sigue.
 * Una reserva sin comprobante es "pendiente" (cuenta en la campana) hasta que se pague, se rechace o venza.
 */
export const eventsFromSharePurchases = (rows: readonly SharePurchaseActivityRow[]): ActivityEvent[] => rows.flatMap((r): ActivityEvent[] => {
  const at = r.updated_at ?? r.created_at;
  const name = offeringLabel(r.offering_id);
  const href = r.status === 'CONFIRMED' ? '/dashboard/portafolio' : '/dashboard/invertir/acciones';
  const base = { id: `share:${r.id}:${r.status}`, area: 'invest' as const, at, href };
  switch (r.status) {
    case 'AWAITING_PAYMENT': {
      const until = r.expires_at && Number.isFinite(Date.parse(r.expires_at))
        ? ` Vence el ${new Date(r.expires_at).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' }).replace(/\.$/, '')}.` : '';
      return [{ ...base, tone: 'attention', pending: true, title: `Reserva de participación: sube tu comprobante (${name})`, detail: `Reservamos el porcentaje mientras pagas y subes el comprobante.${until}` }];
    }
    case 'PAYMENT_SUBMITTED': return [{ ...base, tone: 'progress', title: `Comprobante de participación recibido (${name})`, detail: 'Un administrador lo está revisando. Te avisaremos cuando se confirme.' }];
    case 'CONFIRMED': return [{ ...base, tone: 'success', title: `Participación en utilidades confirmada (${name})`, detail: 'Tu participación ya aparece en el portafolio.' }];
    case 'REJECTED': return [{ ...base, tone: 'info', title: `Participación en utilidades rechazada (${name})`, detail: 'El porcentaje volvió a quedar disponible. Revisa el motivo en la oferta.' }];
    case 'EXPIRED': return [{ ...base, tone: 'info', title: `Reserva de participación vencida (${name})`, detail: 'No recibimos el comprobante a tiempo. Puedes hacer una nueva reserva.' }];
    case 'REVERSED': return [{ ...base, tone: 'info', title: `Participación en utilidades revertida (${name})`, detail: 'La participación se revirtió y el porcentaje volvió a quedar disponible.' }];
    default: return [];
  }
});

export type DocumentReminderInput = {
  needsDocument: boolean; reminder?: { id: string; message: string | null; sentAt: string } | null; closureGraceEndsAt?: string | null;
};
export function eventsFromDocumentReminder(status: DocumentReminderInput | null, now: string): ActivityEvent[] {
  if (!status?.needsDocument) return [];
  if (status.closureGraceEndsAt && Number.isFinite(Date.parse(status.closureGraceEndsAt))) {
    const day = new Date(status.closureGraceEndsAt).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' });
    return [{ id: 'doc:closure', area: 'identity', tone: 'attention', pending: true, at: now, href: '/dashboard/kyc',
      title: 'Valida tu identidad antes del cierre', detail: `Tu cuenta se dará de baja el ${day} si no subes tu documento.` }];
  }
  if (status.reminder && Number.isFinite(Date.parse(status.reminder.sentAt))) {
    return [{ id: `doc:reminder:${status.reminder.id}`, area: 'identity', tone: 'attention', pending: true, at: status.reminder.sentAt, href: '/dashboard/kyc',
      title: 'Sube tu documento de identidad', detail: status.reminder.message ?? 'Con tu documento habilitamos depósitos e inversiones.' }];
  }
  return [];
}

/** Une fuentes, quita duplicados por id y ordena de lo más reciente a lo más antiguo (pendientes primero). */
export function mergeActivity(lists: readonly (readonly ActivityEvent[])[], limit = ACTIVITY_LIMIT): ActivityEvent[] {
  const byId = new Map<string, ActivityEvent>();
  for (const e of lists.flat()) if (Number.isFinite(Date.parse(e.at)) && !byId.has(e.id)) byId.set(e.id, e);
  return [...byId.values()]
    .sort((a, b) => Number(Boolean(b.pending)) - Number(Boolean(a.pending)) || Date.parse(b.at) - Date.parse(a.at))
    .slice(0, limit);
}

export function countUnseenActivity(events: readonly ActivityEvent[], seenAtIso: string | null): number {
  const seen = seenAtIso ? Date.parse(seenAtIso) : NaN;
  const floor = Number.isFinite(seen) ? seen : 0;
  return events.filter(e => e.pending || Date.parse(e.at) > floor).length;
}

/** ISO válido y normalizado, o null. */
export function parseSeenThrough(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** La marca "visto" efectiva es la más reciente entre este navegador y el servidor: nunca retrocede. */
export function latestSeenThrough(local: string | null, remote: string | null): string | null {
  const l = parseSeenThrough(local), r = parseSeenThrough(remote);
  if (!l) return r;
  if (!r) return l;
  return Date.parse(r) > Date.parse(l) ? r : l;
}

export const activityDayKey = (iso: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

export function groupActivityByDay(events: readonly ActivityEvent[]): { day: string; events: ActivityEvent[] }[] {
  const groups: { day: string; events: ActivityEvent[] }[] = [];
  for (const e of events) {
    const day = e.pending ? 'pending' : activityDayKey(e.at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.events.push(e); else groups.push({ day, events: [e] });
  }
  return groups;
}

export function isActivityFeed(value: unknown, owner: string): value is ActivityFeed {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<ActivityFeed>;
  return v.ownerId === owner && typeof v.partial === 'boolean' && Number.isFinite(Date.parse(String(v.asOf))) &&
    Array.isArray(v.events) && v.events.length <= ACTIVITY_LIMIT && v.events.every(e =>
      e && typeof e.id === 'string' && typeof e.title === 'string' && typeof e.detail === 'string' &&
      (ACTIVITY_AREAS as readonly string[]).includes(e.area) && ['progress', 'success', 'info', 'attention'].includes(e.tone) &&
      typeof e.href === 'string' && e.href.startsWith('/') && !e.href.startsWith('//') && Number.isFinite(Date.parse(e.at)));
}

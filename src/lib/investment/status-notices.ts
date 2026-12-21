// Avisos in-app derivados de los estados que ya existen (solicitudes de inversión y mutuos PISÁO).
// No hay tabla nueva ni envío adicional: el correo existente sigue siendo independiente y estas
// tarjetas solo reflejan el estado actual con un tono de acompañamiento.
import { isInterestStatus, type InterestStatus } from './interest-requests';

export type StatusNotice = {
  id: string;
  source: 'interest' | 'pisao';
  tone: 'progress' | 'success' | 'info';
  title: string;
  detail: string;
  at: string;
  href: string;
};

/** 1234567 -> "1.234.567" (siempre punto de miles, sin depender del ICU del entorno). */
export const formatCopDots = (amount: number): string =>
  `COP ${Math.trunc(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

export type NoticeInterestRow = { id: string; offering_label: string; status: string; updated_at: string };
export type NoticeLoanRow = {
  id: string; amount_cop: number; status: string; created_at: string; updated_at: string | null;
  proof_submitted_at: string | null; confirmed_at: string | null; payment_reference: string;
};
export type NoticeInstallmentRow = { loan_id: string; month_no: number; status: string; paid_at: string | null };

const INTEREST_COPY: Record<InterestStatus, { tone: StatusNotice['tone']; title: string; detail: (label: string) => string }> = {
  SUBMITTED: { tone: 'progress', title: 'Recibimos tu solicitud', detail: l => `Ya tenemos tu interés en ${l}. Un asesor la revisará pronto.` },
  IN_REVIEW: { tone: 'progress', title: 'Tu solicitud está en revisión', detail: l => `Estamos revisando ${l}. Vas por buen camino.` },
  CONTACTED: { tone: 'success', title: 'Ya te contactamos', detail: l => `Revisa tu correo o teléfono: hay novedades sobre ${l}.` },
  CLOSED_FORMALIZED: { tone: 'success', title: '¡Inversión formalizada!', detail: l => `Tu solicitud de ${l} quedó formalizada. ¡Bienvenido a bordo!` },
  CLOSED_DECLINED: { tone: 'info', title: 'Tu solicitud no avanzó por ahora', detail: () => 'Puedes explorar otras opciones cuando quieras; aquí estamos para acompañarte.' },
  WITHDRAWN: { tone: 'info', title: 'Retiraste tu solicitud', detail: () => 'Cuando te animes de nuevo, puedes crear otra en un momento.' },
};

const LOAN_HREF = '/dashboard/invertir/financiamiento';
const INTEREST_HREF = '/dashboard/invertir/solicitudes';

export function buildStatusNotices(input: {
  interests: readonly NoticeInterestRow[];
  loans: readonly NoticeLoanRow[];
  installments: readonly NoticeInstallmentRow[];
}, limit = 10): StatusNotice[] {
  const notices: StatusNotice[] = [];
  for (const r of input.interests) {
    if (!isInterestStatus(r.status)) continue;
    const copy = INTEREST_COPY[r.status];
    notices.push({
      id: `interest:${r.id}:${r.status}`, source: 'interest', tone: copy.tone, title: copy.title,
      detail: copy.detail(r.offering_label), at: r.updated_at, href: INTEREST_HREF,
    });
  }
  for (const l of input.loans) {
    const amount = formatCopDots(l.amount_cop);
    const base = { source: 'pisao' as const, href: LOAN_HREF };
    const id = (s: string) => `pisao:${l.id}:${s}`;
    if (l.status === 'AWAITING_PAYMENT') notices.push({ ...base, id: id(l.status), tone: 'progress', title: 'Tu mutuo está listo para avanzar', detail: `Sube el comprobante de ${amount} con la referencia ${l.payment_reference} y lo revisamos enseguida.`, at: l.updated_at ?? l.created_at });
    else if (l.status === 'PAYMENT_SUBMITTED') notices.push({ ...base, id: id(l.status), tone: 'progress', title: 'Comprobante recibido: en revisión', detail: `Estamos validando tu comprobante de ${amount}. Te avisamos apenas esté confirmado.`, at: l.proof_submitted_at ?? l.updated_at ?? l.created_at });
    else if (l.status === 'ACTIVE') notices.push({ ...base, id: id(l.status), tone: 'success', title: '¡Tu mutuo está activo!', detail: `Confirmamos ${amount}. Ya puedes seguir tu calendario de cuotas.`, at: l.confirmed_at ?? l.updated_at ?? l.created_at });
    else if (l.status === 'COMPLETED') notices.push({ ...base, id: id(l.status), tone: 'success', title: '¡Mutuo completado!', detail: `Cerraste tu mutuo de ${amount}. ¡Gracias por tu confianza!`, at: l.updated_at ?? l.created_at });
    else if (l.status === 'REJECTED') notices.push({ ...base, id: id(l.status), tone: 'info', title: 'Necesitamos revisar tu comprobante otra vez', detail: 'Mira la nota del equipo en tu solicitud; puedes enviar uno nuevo o crear otra solicitud.', at: l.updated_at ?? l.created_at });
    else if (l.status === 'EXPIRED') notices.push({ ...base, id: id(l.status), tone: 'info', title: 'Tu solicitud de mutuo venció', detail: 'Sin problema: puedes crear una nueva cuando estés listo.', at: l.updated_at ?? l.created_at });
  }
  // Solo la cuota pagada más reciente de cada mutuo, para no saturar.
  const latestPaid = new Map<string, NoticeInstallmentRow>();
  for (const i of input.installments) {
    if (i.status !== 'PAID' || !i.paid_at) continue;
    const prev = latestPaid.get(i.loan_id);
    if (!prev || i.month_no > prev.month_no) latestPaid.set(i.loan_id, i);
  }
  for (const i of latestPaid.values()) {
    notices.push({
      id: `pisao:${i.loan_id}:installment:${i.month_no}`, source: 'pisao', tone: 'success',
      title: `Cuota ${i.month_no} registrada como pagada`, detail: '¡Gracias por tu puntualidad! Tu calendario sigue al día.',
      at: i.paid_at as string, href: LOAN_HREF,
    });
  }
  return notices.filter(n => Number.isFinite(Date.parse(n.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}

export function isStatusNoticeList(value: unknown, owner: string): value is { ownerId: string; notices: StatusNotice[] } {
  if (!value || typeof value !== 'object') return false;
  const v = value as { ownerId?: unknown; notices?: unknown };
  return v.ownerId === owner && Array.isArray(v.notices) && v.notices.length <= 10 && v.notices.every(n =>
    n && typeof n.id === 'string' && typeof n.title === 'string' && typeof n.detail === 'string' &&
    typeof n.href === 'string' && n.href.startsWith('/') && Number.isFinite(Date.parse(n.at)) &&
    ['progress', 'success', 'info'].includes(n.tone));
}

export const countUnseenNotices = (notices: readonly StatusNotice[], seenAtIso: string | null): number => {
  const seen = seenAtIso ? Date.parse(seenAtIso) : 0;
  return notices.filter(n => Date.parse(n.at) > (Number.isFinite(seen) ? seen : 0)).length;
};

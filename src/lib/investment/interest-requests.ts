import { commercialFiches } from './commercial-fiches';
import { shareOfferings, parseShareTenths, sharePriceCOP } from './share-offerings';
import { isFinancingTerm, isValidFinancingAmount } from './private-financing';

// Non-binding investment interest requests. The server derives every amount from
// the repository catalogs; browser-supplied prices are never trusted.
export const INTEREST_STATUSES = ['SUBMITTED', 'IN_REVIEW', 'CONTACTED', 'CLOSED_FORMALIZED', 'CLOSED_DECLINED', 'WITHDRAWN'] as const;
export type InterestStatus = (typeof INTEREST_STATUSES)[number];
export const INTEREST_OPEN_STATUSES: readonly InterestStatus[] = ['SUBMITTED', 'IN_REVIEW', 'CONTACTED'];

export const INTEREST_STATUS_LABEL: Record<InterestStatus, string> = {
  SUBMITTED: 'Recibida',
  IN_REVIEW: 'En revisión',
  CONTACTED: 'Contactado',
  CLOSED_FORMALIZED: 'Formalizada fuera de la plataforma',
  CLOSED_DECLINED: 'No avanzó',
  WITHDRAWN: 'Retirada',
};

// Mirrors public.investment_interest_transition_allowed (migration 0173).
const TRANSITIONS: Record<InterestStatus, readonly InterestStatus[]> = {
  SUBMITTED: ['IN_REVIEW', 'CONTACTED', 'CLOSED_DECLINED', 'WITHDRAWN'],
  IN_REVIEW: ['CONTACTED', 'CLOSED_FORMALIZED', 'CLOSED_DECLINED', 'WITHDRAWN'],
  CONTACTED: ['IN_REVIEW', 'CLOSED_FORMALIZED', 'CLOSED_DECLINED', 'WITHDRAWN'],
  CLOSED_FORMALIZED: [], CLOSED_DECLINED: [], WITHDRAWN: [],
};
export const isInterestStatus = (v: unknown): v is InterestStatus =>
  typeof v === 'string' && (INTEREST_STATUSES as readonly string[]).includes(v);
export const isOpenInterestStatus = (s: InterestStatus) => INTEREST_OPEN_STATUSES.includes(s);
export const allowedInterestTransitions = (from: InterestStatus): readonly InterestStatus[] => TRANSITIONS[from];
/** Admin transitions never include WITHDRAWN, which only the owner can request. */
export const adminInterestTransitions = (from: InterestStatus) => TRANSITIONS[from].filter(s => s !== 'WITHDRAWN');

export type InterestModality = 'acciones' | 'franquicias' | 'financiamiento';
export const isInterestModality = (v: unknown): v is InterestModality =>
  v === 'acciones' || v === 'franquicias' || v === 'financiamiento';

export type InterestRpcParams = {
  p_modality: InterestModality; p_offering_key: string; p_offering_label: string;
  p_share_tenths: number | null; p_quoted_amount_cop: number | null; p_term_months: number | null;
  p_message: string | null; p_idempotency_key: string;
};

const MESSAGE_MAX = 500;
const KEY_RE = /^[A-Za-z0-9_-]{8,100}$/;
const slug = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

/** Validates untrusted JSON and returns normalized RPC parameters, or null (fail closed). */
export function buildInterestRequest(input: unknown): InterestRpcParams | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const i = input as Record<string, unknown>;
  if (!isInterestModality(i.modality)) return null;
  if (typeof i.idempotencyKey !== 'string' || !KEY_RE.test(i.idempotencyKey)) return null;
  let message: string | null = null;
  if (i.message !== undefined && i.message !== null) {
    if (typeof i.message !== 'string') return null;
    const m = i.message.trim();
    if (m.length > MESSAGE_MAX) return null;
    message = m || null;
  }
  const base = { p_message: message, p_idempotency_key: i.idempotencyKey };
  if (i.modality === 'acciones') {
    const offer = shareOfferings.find(o => o.id === i.offering);
    if (!offer || typeof i.percentage !== 'string') return null;
    const tenths = parseShareTenths(i.percentage, offer.maxPercent);
    if (tenths === null) return null;
    return { ...base, p_modality: 'acciones', p_offering_key: offer.id, p_offering_label: `${offer.name} · ${offer.location}`,
      p_share_tenths: tenths, p_quoted_amount_cop: sharePriceCOP(offer.pricePerPercentCOP, tenths), p_term_months: null };
  }
  if (i.modality === 'franquicias') {
    const option = (commercialFiches.franquicias.options as readonly string[]).find(o => o === i.offering);
    if (!option) return null;
    return { ...base, p_modality: 'franquicias', p_offering_key: `franquicia-${slug(option)}`, p_offering_label: option,
      p_share_tenths: null, p_quoted_amount_cop: null, p_term_months: null };
  }
  if (typeof i.amount !== 'number' || typeof i.term !== 'number' || !isValidFinancingAmount(i.amount) || !isFinancingTerm(i.term)) return null;
  return { ...base, p_modality: 'financiamiento', p_offering_key: `financiamiento-${i.term}m`, p_offering_label: `Financiamiento privado · ${i.term} meses`,
    p_share_tenths: null, p_quoted_amount_cop: i.amount, p_term_months: i.term };
}

export type InterestEvent = { id: string; toStatus: InterestStatus; note: string | null; createdAt: string };
export type InterestRequestView = {
  id: string; modality: InterestModality; offeringLabel: string; shareTenths: number | null;
  quotedAmountCop: number | null; termMonths: number | null; message: string | null;
  status: InterestStatus; userNote: string | null; createdAt: string; updatedAt: string; events: InterestEvent[];
};

// Minimal read model for the dashboard: no amounts, messages or private notes.
export type InterestPreviewItem = Pick<InterestRequestView, 'id' | 'offeringLabel' | 'status' | 'updatedAt'>;
export type InterestPreview = {
  ownerId: string; consulted: number; open: number; closed: number; recent: InterestPreviewItem[];
};
const validPreviewItem = (value: unknown): value is InterestPreviewItem => {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && item.id.length > 0 &&
    typeof item.offeringLabel === 'string' && item.offeringLabel.trim().length > 0 &&
    isInterestStatus(item.status) && typeof item.updatedAt === 'string' && Number.isFinite(Date.parse(item.updatedAt));
};

export function buildInterestPreview(ownerId: string, rows: unknown): InterestPreview | null {
  if (!ownerId || !Array.isArray(rows) || rows.length > 50) return null;
  const items: InterestPreviewItem[] = [];
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== 'object' || row.user_id !== ownerId) return null;
    const item = { id: row.id, offeringLabel: row.offering_label, status: row.status, updatedAt: row.updated_at };
    if (!validPreviewItem(item) || ids.has(item.id)) return null;
    ids.add(item.id);
    items.push(item);
  }
  const open = items.filter(item => isOpenInterestStatus(item.status)).length;
  items.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id.localeCompare(b.id));
  return { ownerId, consulted: items.length, open, closed: items.length - open, recent: items.slice(0, 3) };
}

export function isInterestPreview(value: unknown, ownerId: string): value is InterestPreview {
  if (!ownerId || !value || typeof value !== 'object') return false;
  const data = value as InterestPreview;
  return data.ownerId === ownerId && Number.isInteger(data.consulted) && data.consulted >= 0 && data.consulted <= 50 &&
    Number.isInteger(data.open) && data.open >= 0 && Number.isInteger(data.closed) && data.closed >= 0 &&
    data.open + data.closed === data.consulted && Array.isArray(data.recent) &&
    data.recent.length === Math.min(data.consulted, 3) && data.recent.every(validPreviewItem) &&
    new Set(data.recent.map(item => item.id)).size === data.recent.length &&
    data.recent.filter(item => isOpenInterestStatus(item.status)).length <= data.open &&
    data.recent.filter(item => !isOpenInterestStatus(item.status)).length <= data.closed;
}

export const INTEREST_SEEN_STORAGE_KEY = 'ctg.interest.seen';

/** Requests with a visible, admin-driven event newer than the last visit to the list. */
export function countUnseenInterestUpdates(requests: ReadonlyArray<{ events: ReadonlyArray<{ createdAt: string; toStatus?: string }> }>, seenAt: string | null): number {
  const seen = seenAt ? Date.parse(seenAt) : 0;
  const floor = Number.isFinite(seen) ? seen : 0;
  return requests.filter(r => r.events.some((e, i) => i > 0 && e.toStatus !== 'WITHDRAWN' && Date.parse(e.createdAt) > floor)).length;
}

export type InterestFunnelRow = { modality: string; status: string; createdAt: string; firstResponseAt: string | null };

/** Funnel metrics for the superadmin queue. Response time is the median hours to the first admin event. */
export function summarizeInterestFunnel(rows: readonly InterestFunnelRow[]) {
  const byModality: Record<string, { total: number; open: number; formalized: number }> = {};
  const hours: number[] = [];
  let formalized = 0, declined = 0;
  for (const r of rows) {
    const m = (byModality[r.modality] ??= { total: 0, open: 0, formalized: 0 });
    m.total++;
    if (r.status === 'SUBMITTED' || r.status === 'IN_REVIEW' || r.status === 'CONTACTED') m.open++;
    if (r.status === 'CLOSED_FORMALIZED') { m.formalized++; formalized++; }
    if (r.status === 'CLOSED_DECLINED') declined++;
    if (r.firstResponseAt) {
      const h = (Date.parse(r.firstResponseAt) - Date.parse(r.createdAt)) / 3_600_000;
      if (Number.isFinite(h) && h >= 0) hours.push(h);
    }
  }
  hours.sort((a, b) => a - b);
  const mid = hours.length >> 1;
  const medianResponseHours = hours.length === 0 ? null : hours.length % 2 ? hours[mid] : (hours[mid - 1] + hours[mid]) / 2;
  const decided = formalized + declined;
  return { total: rows.length, byModality, medianResponseHours, formalizationRatePct: decided === 0 ? null : Math.round((formalized * 100) / decided) };
}

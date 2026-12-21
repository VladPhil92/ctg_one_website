import { shareOfferings } from '@/lib/investment/share-offerings';

export const UPDATE_KINDS = ['AVANCE', 'HITO', 'FINANCIERO', 'IMPACTO'] as const;
export type UpdateKind = typeof UPDATE_KINDS[number];
export const VISIBILITY = ['DRAFT', 'PUBLISHED', 'HIDDEN'] as const;
export type Visibility = typeof VISIBILITY[number];
export const COMMENT_STATUS = ['PENDING', 'APPROVED', 'HIDDEN'] as const;

export const UPDATE_KIND_LABEL: Record<UpdateKind, string> = {
  AVANCE: 'Avance', HITO: 'Hito', FINANCIERO: 'Informe financiero', IMPACTO: 'Impacto',
};

/** Máximo de comentarios por usuario en 24 h (anti spam), contando los pendientes. */
export const MAX_COMMENTS_PER_DAY = 5;

export const OFFERING_IDS: string[] = shareOfferings.map(o => o.id);
export const offeringLabel = (id: string) => {
  const o = shareOfferings.find(x => x.id === id);
  return o ? `${o.name} · ${o.location}` : id;
};

export function cleanText(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  return text.length >= min && text.length <= max ? text : null;
}

export const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Solo el primer nombre se muestra a otros inversores. */
export function authorLabel(fullName: string | null | undefined): string {
  const first = (fullName ?? '').trim().split(/\s+/)[0]?.slice(0, 30);
  return first ? `Inversor ${first}` : 'Inversor CTG One';
}

export type PublicUpdate = {
  id: string; offeringId: string; offeringLabel: string; kind: UpdateKind; title: string; body: string;
  publishedAt: string; comments: { id: string; author: string; body: string; createdAt: string; mine: boolean; pending: boolean }[];
};
export type PublicMetric = { id: string; offeringId: string; offeringLabel: string; label: string; value: number; unit: string; asOf: string };

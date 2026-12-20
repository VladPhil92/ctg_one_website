// Read-only projection of the user's own COP top-up claims.
// A claim is participant evidence, not money. Only `reconciled` claims have credited Saldo CTG.
export type TopupClaimState = 'submitted' | 'verified' | 'reconciled' | 'rejected';

export type TopupClaim = {
  id: string;
  rail: 'bank_transfer' | 'bre_b_qr';
  amountCents: number;
  reference: string;
  state: TopupClaimState;
  rejectionReason: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type TopupClaimsView = { ownerId: string; claims: TopupClaim[]; pendingCents: number };

export type TopupClaimRow = {
  id: string; user_id: string; rail: string; amount_cents: number | string;
  external_reference: string; state: string; rejection_reason: string | null;
  created_at: string; verified_at: string | null; reconciled_at: string | null; rejected_at: string | null;
};

const STATES: TopupClaimState[] = ['submitted', 'verified', 'reconciled', 'rejected'];
export const isTopupClaimState = (value: unknown): value is TopupClaimState =>
  typeof value === 'string' && (STATES as string[]).includes(value);

function positiveCents(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Claims still awaiting a decision. Never part of the spendable balance. */
export const isPendingTopupState = (state: TopupClaimState) => state === 'submitted' || state === 'verified';

/** Returns null when any row is not the caller's own or is malformed (fail closed). */
export function buildTopupClaims(rows: TopupClaimRow[], userId: string): TopupClaimsView | null {
  const claims: TopupClaim[] = [];
  let pendingCents = 0;
  for (const row of rows) {
    const cents = positiveCents(row.amount_cents);
    if (row.user_id !== userId || cents === null || !isTopupClaimState(row.state) ||
        (row.rail !== 'bank_transfer' && row.rail !== 'bre_b_qr') || !Number.isFinite(Date.parse(row.created_at))) return null;
    if (isPendingTopupState(row.state)) {
      pendingCents += cents;
      if (!Number.isSafeInteger(pendingCents)) return null;
    }
    const resolvedAt = row.state === 'reconciled' ? row.reconciled_at : row.state === 'rejected' ? row.rejected_at : null;
    claims.push({
      id: row.id, rail: row.rail, amountCents: cents, reference: row.external_reference, state: row.state,
      rejectionReason: row.state === 'rejected' ? row.rejection_reason : null,
      createdAt: row.created_at, resolvedAt,
    });
  }
  return { ownerId: userId, claims, pendingCents };
}

export function isTopupClaimsView(value: unknown, userId: string): value is TopupClaimsView {
  if (!value || typeof value !== 'object') return false;
  const v = value as TopupClaimsView;
  return v.ownerId === userId && Array.isArray(v.claims) && Number.isSafeInteger(v.pendingCents) && v.pendingCents >= 0 &&
    v.claims.every(c => c && typeof c.id === 'string' && isTopupClaimState(c.state) && Number.isSafeInteger(c.amountCents) && c.amountCents > 0);
}

export function topupStateCopy(state: TopupClaimState): { label: string; detail: string } {
  switch (state) {
    case 'submitted': return { label: 'En verificación', detail: 'Estamos comprobando el movimiento en el banco. Aún no está en tu saldo disponible.' };
    case 'verified': return { label: 'Verificada, por acreditar', detail: 'El movimiento fue confirmado. Falta la conciliación final para acreditarlo.' };
    case 'reconciled': return { label: 'Acreditada', detail: 'Ya está en tu Saldo CTG.' };
    case 'rejected': return { label: 'Rechazada', detail: 'No se acreditó. Revisa el motivo y envía una nueva solicitud si corresponde.' };
  }
}


export type TopupPendingSummary = { ownerId: string; pendingCents: number; pendingCount: number; hasMore: boolean };
export const PENDING_SUMMARY_LIMIT = 20;
type PendingRow = Pick<TopupClaimRow, 'id' | 'user_id' | 'state' | 'amount_cents'>;

/** Validate the complete bounded read, including the extra row used as a truncation sentinel. */
export function buildTopupPendingSummary(rows: PendingRow[], userId: string): TopupPendingSummary | null {
  if (rows.length > PENDING_SUMMARY_LIMIT + 1) return null;
  const seen = new Set<string>();
  let pendingCents = 0;
  for (const [index, row] of rows.entries()) {
    const cents = positiveCents(row.amount_cents);
    if (row.user_id !== userId || typeof row.id !== 'string' || !row.id || seen.has(row.id) ||
        (row.state !== 'submitted' && row.state !== 'verified') || cents === null) return null;
    seen.add(row.id);
    if (index < PENDING_SUMMARY_LIMIT) pendingCents += cents;
    if (!Number.isSafeInteger(pendingCents)) return null;
  }
  return { ownerId: userId, pendingCents, pendingCount: Math.min(rows.length, PENDING_SUMMARY_LIMIT), hasMore: rows.length > PENDING_SUMMARY_LIMIT };
}

export function parseTopupPendingSummary(value: unknown, userId: string): TopupPendingSummary | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as TopupPendingSummary;
  if (v.ownerId !== userId || !Number.isSafeInteger(v.pendingCents) || !Number.isSafeInteger(v.pendingCount) ||
      v.pendingCount < 0 || v.pendingCount > PENDING_SUMMARY_LIMIT || v.pendingCents < v.pendingCount ||
      (v.pendingCount === 0) !== (v.pendingCents === 0) || typeof v.hasMore !== 'boolean' ||
      (v.hasMore && v.pendingCount !== PENDING_SUMMARY_LIMIT)) return null;
  return { ownerId: v.ownerId, pendingCents: v.pendingCents, pendingCount: v.pendingCount, hasMore: v.hasMore };
}

// Métricas del embudo de aprobación (solicitudes de inversión + mutuos PISÁO) para SUPER_ADMIN.
// Aritmética entera; el tiempo medio se redondea solo para mostrarlo.
import { INTEREST_STATUSES } from './interest-requests';
const PISAO_STATUSES = ['AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE', 'COMPLETED', 'REJECTED', 'EXPIRED'] as const;

export type FunnelInterestRow = { status: string; quoted_amount_cop: number | string | null; created_at: string };
export type FunnelLoanRow = { status: string; amount_cop: number | string; created_at: string; proof_submitted_at: string | null; confirmed_at: string | null };
type Bucket = { count: number; amountCop: number };

export type InvestmentFunnelMetrics = {
  interests: { total: number; byStatus: Record<string, Bucket>; pendingReview: number };
  pisao: { total: number; byStatus: Record<string, Bucket>; proofsPendingReview: number; avgApprovalHours: number | null; approvedSamples: number; oldestPendingHours: number | null };
  pendingTotal: number;
};

const num = (v: number | string | null) => { const n = Number(v ?? 0); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const add = (map: Record<string, Bucket>, key: string, amount: number) => { const b = (map[key] ??= { count: 0, amountCop: 0 }); b.count++; b.amountCop += amount; };

export function summarizeInvestmentFunnel(interests: readonly FunnelInterestRow[], loans: readonly FunnelLoanRow[], nowMs: number): InvestmentFunnelMetrics {
  const iBy: Record<string, Bucket> = Object.fromEntries(INTEREST_STATUSES.map(s => [s, { count: 0, amountCop: 0 }]));
  for (const r of interests) add(iBy, r.status, num(r.quoted_amount_cop));
  const lBy: Record<string, Bucket> = Object.fromEntries(PISAO_STATUSES.map(s => [s, { count: 0, amountCop: 0 }]));
  let hoursSum = 0, samples = 0, oldest: number | null = null;
  for (const l of loans) {
    add(lBy, l.status, num(l.amount_cop));
    if (l.proof_submitted_at && l.confirmed_at && (l.status === 'ACTIVE' || l.status === 'COMPLETED')) {
      const h = (Date.parse(l.confirmed_at) - Date.parse(l.proof_submitted_at)) / 3_600_000;
      if (Number.isFinite(h) && h >= 0) { hoursSum += h; samples++; }
    }
    if (l.status === 'PAYMENT_SUBMITTED' && l.proof_submitted_at) {
      const h = (nowMs - Date.parse(l.proof_submitted_at)) / 3_600_000;
      if (Number.isFinite(h) && h >= 0 && (oldest === null || h > oldest)) oldest = h;
    }
  }
  const pendingInterests = (iBy.SUBMITTED?.count ?? 0) + (iBy.IN_REVIEW?.count ?? 0);
  const proofs = lBy.PAYMENT_SUBMITTED?.count ?? 0;
  return {
    interests: { total: interests.length, byStatus: iBy, pendingReview: pendingInterests },
    pisao: {
      total: loans.length, byStatus: lBy, proofsPendingReview: proofs,
      avgApprovalHours: samples ? Math.round((hoursSum / samples) * 10) / 10 : null, approvedSamples: samples,
      oldestPendingHours: oldest === null ? null : Math.round(oldest * 10) / 10,
    },
    pendingTotal: pendingInterests + proofs,
  };
}

export function formatDuration(hours: number | null): string {
  if (hours === null) return 'Sin datos aún';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${hours.toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`;
  return `${(hours / 24).toLocaleString('es-CO', { maximumFractionDigits: 1 })} días`;
}

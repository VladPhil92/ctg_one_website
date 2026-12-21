/**
 * Rangos de participación del inversor (PROPUESTA, solo lectura).
 *
 * - Se deriva únicamente de datos ya verificados: antigüedad de la cuenta,
 *   capital comprometido (centavos enteros) y referidos con inversión verificada.
 * - NO otorga dinero, CTGO, descuentos ni acceso: los beneficios por rango están
 *   pendientes de aprobación comercial y legal (ver docs/product/INVESTOR_PARTICIPATION_PLAN.md).
 * - Los umbrales son configuración propuesta, no una regla de negocio aprobada.
 */
export const PARTICIPATION_RANKS = ['Explorador', 'Aliado', 'Socio', 'Embajador'] as const;
export type ParticipationRank = typeof PARTICIPATION_RANKS[number];

export const TENURE_MONTH_STEPS = [3, 6, 12] as const;
/** Centavos de COP: 1 = cualquier aporte, 5.000.000 COP, 20.000.000 COP. */
export const CAPITAL_CENT_STEPS = [1, 500_000_000, 2_000_000_000] as const;
export const REFERRAL_STEPS = [1, 3, 5] as const;
const RANK_MIN_POINTS = [0, 2, 4, 7] as const;

export type ParticipationInput = {
  accountCreatedAt: string | null;
  committedCents: number | null;
  qualifiedReferrals: number | null;
  now?: Date;
};

export type ParticipationPillar = { level: number; maxLevel: 3; next: number | null };

export type ParticipationSummary = {
  tenureMonths: number | null;
  tenure: ParticipationPillar;
  capital: ParticipationPillar;
  referrals: ParticipationPillar;
  points: number;
  rank: ParticipationRank;
  nextRank: ParticipationRank | null;
  pointsToNextRank: number | null;
};

function pillar(value: number | null, steps: readonly number[]): ParticipationPillar {
  const safe = value !== null && Number.isSafeInteger(value) && value >= 0 ? value : 0;
  const level = steps.filter(step => safe >= step).length;
  return { level, maxLevel: 3, next: level < steps.length ? steps[level] : null };
}

export function wholeMonthsBetween(from: Date, to: Date): number {
  let months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

export function computeParticipation(input: ParticipationInput): ParticipationSummary {
  const created = input.accountCreatedAt ? new Date(input.accountCreatedAt) : null;
  const tenureMonths = created && !Number.isNaN(created.getTime())
    ? wholeMonthsBetween(created, input.now ?? new Date())
    : null;
  const tenure = pillar(tenureMonths, TENURE_MONTH_STEPS);
  const capital = pillar(input.committedCents, CAPITAL_CENT_STEPS);
  const referrals = pillar(input.qualifiedReferrals, REFERRAL_STEPS);
  const points = tenure.level + capital.level + referrals.level;
  let rankIndex = 0;
  RANK_MIN_POINTS.forEach((min, index) => { if (points >= min) rankIndex = index; });
  const nextIndex = rankIndex + 1;
  return {
    tenureMonths, tenure, capital, referrals, points,
    rank: PARTICIPATION_RANKS[rankIndex],
    nextRank: nextIndex < PARTICIPATION_RANKS.length ? PARTICIPATION_RANKS[nextIndex] : null,
    pointsToNextRank: nextIndex < PARTICIPATION_RANKS.length ? RANK_MIN_POINTS[nextIndex] - points : null,
  };
}

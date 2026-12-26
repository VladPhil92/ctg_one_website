// Read-only presentation math for the "capital + ganancia = total" investment card.
// Uses only already-confirmed figures (integer cents); never projects or invents amounts.
//
// Definitions (explicit on purpose):
// - capital      = lots committed + PISÁO mutuo capital invested (same figure as before).
// - ganancia     = interest REGISTERED AS PAID (installments marked paid by the administrator).
//                  Scheduled/accrued interest not yet paid is NOT gain; it is shown apart as "por cobrar".
// - total        = capital + ganancia.
// - rendimiento  = ganancia / capital of mutuos only (lots have no registered returns), in basis points.
export type InvestmentGrowthInput = {
  lotsCommittedCents: number;
  mutuoInvestedCents: number;
  interestPaidCents: number;
  interestRemainingCents: number;
  interestTimeline?: ReadonlyArray<{ date: string; cents: number }>;
};
export type InvestmentGrowth = {
  capitalCents: number;
  gainCents: number;
  totalCents: number;
  pendingInterestCents: number;
  /** Basis points (1% = 100) of paid interest over mutuo capital; null when there is no mutuo capital. */
  yieldBp: number | null;
  /** Basis points of the scheduled interest that is already paid; null when nothing is scheduled. */
  collectedBp: number | null;
  /** Total over time when the paid-interest timeline reconciles; otherwise null (chart hidden). */
  series: GrowthPoint[] | null;
};

const valid = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const ratioBp = (num: number, den: number) => den > 0 ? Number((BigInt(num) * BigInt(10000)) / BigInt(den)) : null;

export function buildInvestmentGrowth(input: InvestmentGrowthInput): InvestmentGrowth | null {
  const { lotsCommittedCents: lots, mutuoInvestedCents: mutuo, interestPaidCents: paid, interestRemainingCents: pending } = input;
  if (![lots, mutuo, paid, pending].every(valid)) return null;
  const capital = lots + mutuo;
  const total = capital + paid;
  if (!Number.isSafeInteger(capital) || !Number.isSafeInteger(total) || !Number.isSafeInteger(paid + pending)) return null;
  return {
    capitalCents: capital, gainCents: paid, totalCents: total, pendingInterestCents: pending,
    yieldBp: ratioBp(paid, mutuo), collectedBp: ratioBp(paid, paid + pending),
    series: buildGrowthSeries(capital, input.interestTimeline, paid),
  };
}

/** 1250 -> "12,5 %"; floors to one decimal (never rounds a gain up). */
export function formatBp(bp: number): string {
  const tenths = Math.floor(bp / 10);
  return `${Math.floor(tenths / 10)}${tenths % 10 ? ',' + (tenths % 10) : ''} %`;
}

export type GrowthPoint = { date: string | null; totalCents: number };
/**
 * Total over time: starts at the capital, then steps up with every day on which interest was registered as paid.
 * Returns null unless the timeline reconciles exactly with the paid-interest figure (fail closed).
 */
export function buildGrowthSeries(capitalCents: number, timeline: ReadonlyArray<{ date: string; cents: number }> | undefined, gainCents: number): GrowthPoint[] | null {
  if (!timeline || timeline.length === 0 || !valid(capitalCents) || !valid(gainCents)) return null;
  const points: GrowthPoint[] = [{ date: null, totalCents: capitalCents }];
  let running = capitalCents;
  for (const e of timeline) {
    if (!valid(e.cents) || e.cents === 0) return null;
    running += e.cents;
    if (!Number.isSafeInteger(running)) return null;
    points.push({ date: e.date, totalCents: running });
  }
  return running === capitalCents + gainCents ? points : null;
}

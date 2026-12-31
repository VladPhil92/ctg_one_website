// Tasa mensual vencida por plazo (decisión de Pablo, 2026-12-31): 12 meses 3 %, 24 meses 2,6 %, 36 meses 2,3 %.
// En puntos básicos (enteros) para no usar punto flotante en el cálculo autoritativo. Debe coincidir con
// public._pisao_rate_bp_for_term (migración 0219).
export const privateFinancing = {
  monthlyRateBpByTerm: { 12: 300, 24: 260, 36: 230 } as const,
  // Tasa efectiva anual equivalente, redondeada hacia arriba a punto básico (se compara con el tope de usura).
  effectiveAnnualBpByTerm: { 12: 4258, 24: 3608, 36: 3138 } as const,
  minimumCOP: 100_000,
  maximumCOP: 100_000_000,
  terms: [12, 24, 36] as const,
} as const;

export function isValidFinancingAmount(value: number): boolean {
  return Number.isSafeInteger(value) &&
    value >= privateFinancing.minimumCOP && value <= privateFinancing.maximumCOP;
}

// Illustrative monthly amount before any principal repayment.
export function illustrativeMonthlyAmount(value: number, term: FinancingTerm): number | null {
  return isValidFinancingAmount(value) ? monthlyInterestCOP(value, term) : null;
}

export function monthlyRateBpForTerm(term: FinancingTerm): number {
  return privateFinancing.monthlyRateBpByTerm[term];
}

// Tasa mensual como fracción solo para mostrar (nunca para calcular dinero).
export function monthlyRateForTerm(term: FinancingTerm): number {
  return monthlyRateBpForTerm(term) / 10_000;
}

// Texto de la tasa mensual para pantallas: 3 %, 2,6 %, 2,3 %.
export function formatMonthlyRate(term: FinancingTerm, es = true): string {
  const text = String(monthlyRateBpForTerm(term) / 100);
  return (es ? text.replace('.', ',') : text) + (es ? ' %' : '%');
}

export function formatEffectiveAnnualRate(term: FinancingTerm, es = true): string {
  const bp = privateFinancing.effectiveAnnualBpByTerm[term];
  const text = `${Math.trunc(bp / 100)}${es ? ',' : '.'}${String(bp % 100).padStart(2, '0')}`;
  return es ? `${text} %` : `${text}%`;
}

// Integer round-half-up of balance * rate_bp / 10000. Mirrors public._pisao_monthly_interest(balance, rate_bp)
// (migration 0219). 12 → 300 bp (3 %), 24 → 260 bp (2,6 %), 36 → 230 bp (2,3 %).
export function monthlyInterestCOP(balance: number, term: FinancingTerm): number {
  return Math.floor((balance * monthlyRateBpForTerm(term) + 5_000) / 10_000);
}

export function effectiveAnnualRate(monthlyRate: number): number {
  return Math.pow(1 + monthlyRate, 12) - 1;
}

export type FinancingTerm = typeof privateFinancing.terms[number];

export function isFinancingTerm(value: number): value is FinancingTerm {
  return privateFinancing.terms.some(term => term === value);
}

// Illustration assumes equal principal installments in the final three months,
// paid at month end. Interest is calculated on each month's opening balance.
export function projectPrivateFinancing(amount: number, term: number) {
  if (!isValidFinancingAmount(amount) || !isFinancingTerm(term)) return null;
  const installment = Math.floor(amount / 3);
  let balance = amount;
  const rows = Array.from({ length: term }, (_, index) => {
    const month = index + 1;
    const interest = monthlyInterestCOP(balance, term);
    const principal = month < term - 2 ? 0 : month === term ? balance : installment;
    const openingBalance = balance;
    balance -= principal;
    return { month, openingBalance, interest, principal, payment: interest + principal, balance };
  });
  const totalInterest = rows.reduce((sum, row) => sum + row.interest, 0);
  return { rows, totalInterest, totalReceived: amount + totalInterest };
}

export function parseFinancingSelection(amount: string | undefined, term: string | undefined) {
  if (!amount || !term || !/^\d+$/.test(amount) || !/^\d+$/.test(term)) return null;
  const parsedAmount = Number(amount);
  const parsedTerm = Number(term);
  return isValidFinancingAmount(parsedAmount) && isFinancingTerm(parsedTerm)
    ? { amount: parsedAmount, term: parsedTerm } : null;
}

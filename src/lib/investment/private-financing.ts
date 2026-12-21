export const privateFinancing = {
  monthlyRate: 0.03,
  minimumCOP: 100_000,
  maximumCOP: 100_000_000,
  terms: [12, 24, 36] as const,
} as const;

export function isValidFinancingAmount(value: number): boolean {
  return Number.isSafeInteger(value) &&
    value >= privateFinancing.minimumCOP && value <= privateFinancing.maximumCOP;
}

// Illustrative monthly amount before any principal repayment.
export function illustrativeMonthlyAmount(value: number): number | null {
  return isValidFinancingAmount(value) ? Math.round(value * privateFinancing.monthlyRate) : null;
}

// Integer round-half-up of balance * 3 / 100. Mirrors public._pisao_monthly_interest (migration 0176).
export function monthlyInterestCOP(balance: number): number {
  return Math.floor((balance * 3 + 50) / 100);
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
    const interest = monthlyInterestCOP(balance);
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

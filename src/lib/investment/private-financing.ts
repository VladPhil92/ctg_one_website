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

export function effectiveAnnualRate(monthlyRate: number): number {
  return Math.pow(1 + monthlyRate, 12) - 1;
}

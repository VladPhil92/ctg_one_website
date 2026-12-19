// Read-only contract for the authenticated Dashboard. Each domain can fail independently.
export type FinancialSection<T> = { state: 'ready'; data: T } | { state: 'error' };
export type DashboardFinancialActivity = {
  id: string;
  category: 'wallet' | 'investment';
  title: string;
  amountCents: number;
  direction: 'credit' | 'debit' | 'neutral';
  currency: string;
  date: string;
};
export type DashboardFinancialSnapshot = {
  version: 'dashboard-financial-v1';
  ownerId: string;
  asOf: string;
  wallet: FinancialSection<{ currency: string; availableCents: number } | null>;
  investment: FinancialSection<{ committedCents: number; allocationCount: number }>;
  activity: FinancialSection<DashboardFinancialActivity[]>;
};

export function safeNonnegativeCents(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function sumCommittedCapital(values: unknown[]): number | null {
  let total = 0;
  for (const value of values) {
    const cents = safeNonnegativeCents(value);
    if (cents === null || !Number.isSafeInteger(total + cents)) return null;
    total += cents;
  }
  return total;
}

export function mergeFinancialActivity(items: DashboardFinancialActivity[], limit = 5) {
  return [...items].sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || b.id.localeCompare(a.id)).slice(0, limit);
}

export function isDashboardFinancialSnapshot(value: unknown): value is DashboardFinancialSnapshot {
  if (!value || typeof value !== 'object') return false;
  const s = value as DashboardFinancialSnapshot;
  const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
  const currency = (v: unknown) => typeof v === 'string' && /^[A-Z]{3}$/.test(v);
  const cents = (v: unknown) => typeof v === 'number' && safeNonnegativeCents(v) !== null;
  if (s.version !== 'dashboard-financial-v1' || typeof s.ownerId !== 'string' || !s.ownerId || !date(s.asOf) || !s.wallet || !s.investment || !s.activity) return false;
  if (s.wallet.state !== 'error' && (s.wallet.state !== 'ready' ||
      (s.wallet.data !== null && (!s.wallet.data || !currency(s.wallet.data.currency) || !cents(s.wallet.data.availableCents))))) return false;
  if (s.investment.state !== 'error' && (s.investment.state !== 'ready' || !s.investment.data ||
      !cents(s.investment.data.committedCents) || !cents(s.investment.data.allocationCount))) return false;
  if (s.activity.state === 'error') return true;
  return s.activity.state === 'ready' && Array.isArray(s.activity.data) && s.activity.data.length <= 5 &&
    s.activity.data.every(item => item && typeof item.id === 'string' && typeof item.title === 'string' &&
      (item.category === 'wallet' || item.category === 'investment') &&
      (item.direction === 'credit' || item.direction === 'debit' || item.direction === 'neutral') &&
      cents(item.amountCents) && currency(item.currency) && date(item.date));
}

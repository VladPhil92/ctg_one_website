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

export const FINANCIAL_HISTORY_LIMIT = 100;
export type FinancialHistory = { ownerId: string; asOf: string; items: DashboardFinancialActivity[]; hasMore: boolean };
export type FinancialHistoryRows = {
  ledger: Array<{ id: string; user_id: string; status: string; currency: string; amount_cents: unknown; direction: string; occurred_at: string }>;
  credits: Array<{ id: string; participant_user_id: string; entry_type: string; amount_cents: unknown; created_at: string }>;
  allocations: Array<{ id: string; participant_user_id: string; is_ctg_internal: boolean; capital_committed_cents: unknown; created_at: string; lot: unknown }>;
};

function validFinancialHistoryItem(item: DashboardFinancialActivity): boolean {
  if (!item || typeof item.id !== 'string' || !item.id || typeof item.title !== 'string' || !item.title ||
      typeof item.amountCents !== 'number' || safeNonnegativeCents(item.amountCents) === null ||
      typeof item.currency !== 'string' || !/^[A-Z]{3}$/.test(item.currency) ||
      typeof item.date !== 'string' || !Number.isFinite(Date.parse(item.date))) return false;
  return (item.category === 'wallet' && item.id.startsWith('wallet-') && (item.direction === 'credit' || item.direction === 'debit')) ||
    (item.category === 'investment' && item.currency === 'COP' &&
      ((item.id.startsWith('credit-') && item.direction === 'credit' && item.amountCents > 0) ||
       (item.id.startsWith('allocation-') && item.direction === 'neutral')));
}

/** Read-only bounded union of canonical domains; does not sum them or infer a balance. */
export function buildFinancialHistory(rows: FinancialHistoryRows, ownerId: string, asOf: string): FinancialHistory | null {
  if (!ownerId || !Number.isFinite(Date.parse(asOf)) ||
      [rows.ledger, rows.credits, rows.allocations].some(list => !Array.isArray(list) || list.length > FINANCIAL_HISTORY_LIMIT + 1)) return null;
  const items: DashboardFinancialActivity[] = [];
  const seen = new Set<string>();
  const add = (id: string, item: Omit<DashboardFinancialActivity, 'id'>, prefix: string) => {
    if (typeof id !== 'string' || !id) return false;
    const candidate = { ...item, id: prefix + id };
    if (seen.has(candidate.id) || !validFinancialHistoryItem(candidate)) return false;
    seen.add(candidate.id);
    items.push(candidate);
    return true;
  };
  for (const row of rows.ledger) {
    const amountCents = safeNonnegativeCents(row.amount_cents);
    if (row.user_id !== ownerId || row.status !== 'posted' || amountCents === null ||
        (row.direction !== 'credit' && row.direction !== 'debit') ||
        !add(row.id, { category: 'wallet', title: 'Movimiento de Wallet', amountCents, direction: row.direction, currency: row.currency, date: row.occurred_at }, 'wallet-')) return null;
  }
  for (const row of rows.credits) {
    const amountCents = safeNonnegativeCents(row.amount_cents);
    if (row.participant_user_id !== ownerId || row.entry_type !== 'SETTLEMENT_CREDIT' || amountCents === null ||
        !add(row.id, { category: 'investment', title: 'Liquidación de inversión', amountCents, direction: 'credit', currency: 'COP', date: row.created_at }, 'credit-')) return null;
  }
  for (const row of rows.allocations) {
    const amountCents = safeNonnegativeCents(row.capital_committed_cents);
    const lot = row.lot as { beer_style?: unknown } | null;
    if (row.participant_user_id !== ownerId || row.is_ctg_internal !== false || amountCents === null ||
        !add(row.id, { category: 'investment', title: typeof lot?.beer_style === 'string' && lot.beer_style ? 'CTG Craft Beer · ' + lot.beer_style : 'Participación en lote',
          amountCents, direction: 'neutral', currency: 'COP', date: row.created_at }, 'allocation-')) return null;
  }
  return { ownerId, asOf, items: mergeFinancialActivity(items, FINANCIAL_HISTORY_LIMIT), hasMore: items.length > FINANCIAL_HISTORY_LIMIT };
}

export function parseFinancialHistory(value: unknown, ownerId: string): FinancialHistory | null {
  if (!value || typeof value !== 'object') return null;
  const history = value as FinancialHistory;
  if (history.ownerId !== ownerId || typeof history.asOf !== 'string' || !Number.isFinite(Date.parse(history.asOf)) ||
      typeof history.hasMore !== 'boolean' || !Array.isArray(history.items) || history.items.length > FINANCIAL_HISTORY_LIMIT ||
      (history.hasMore && history.items.length !== FINANCIAL_HISTORY_LIMIT) || !history.items.every(validFinancialHistoryItem) ||
      new Set(history.items.map(item => item.id)).size !== history.items.length) return null;
  const items = mergeFinancialActivity(history.items, FINANCIAL_HISTORY_LIMIT);
  return { ownerId, asOf: history.asOf, hasMore: history.hasMore, items };
}

export function filterFinancialHistory(items: DashboardFinancialActivity[], category: 'all' | 'wallet' | 'investment', direction: 'all' | DashboardFinancialActivity['direction'], query: string) {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-CO').trim();
  const term = normalize(query);
  return items.filter(item => (category === 'all' || item.category === category) &&
    (direction === 'all' || item.direction === direction) && (!term || normalize(item.title + ' ' + item.currency).includes(term)));
}

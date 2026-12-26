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
  privateFinancing?: FinancialSection<PisaoPortfolio>;
  copAccount?: CopAccountRead;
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
  if (s.privateFinancing !== undefined && (!s.privateFinancing || s.privateFinancing.state !== 'error' && (s.privateFinancing.state !== 'ready' || !parsePisaoPortfolio(s.privateFinancing.data, s.ownerId)))) return false;
  if (s.copAccount !== undefined && (s.wallet.state !== 'ready' || !s.wallet.data || s.wallet.data.currency !== 'COP' ||
      !parseCopAccountRead(s.copAccount, { ownerId: s.ownerId, asOf: s.asOf, availableCents: s.wallet.data.availableCents }))) return false;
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
  privateFinancing?: DashboardFinancialActivity[];
};

function validFinancialHistoryItem(item: DashboardFinancialActivity): boolean {
  if (!item || typeof item.id !== 'string' || !item.id || typeof item.title !== 'string' || !item.title ||
      typeof item.amountCents !== 'number' || safeNonnegativeCents(item.amountCents) === null ||
      typeof item.currency !== 'string' || !/^[A-Z]{3}$/.test(item.currency) ||
      typeof item.date !== 'string' || !Number.isFinite(Date.parse(item.date))) return false;
  return (item.category === 'wallet' && item.id.startsWith('wallet-') && (item.direction === 'credit' || item.direction === 'debit')) ||
    (item.category === 'investment' && item.currency === 'COP' &&
      ((item.id.startsWith('credit-') && item.direction === 'credit' && item.amountCents > 0) ||
       ((item.id.startsWith('allocation-') || item.id.startsWith('pisao-activated-')) && item.direction === 'neutral') ||
       ((item.id.startsWith('pisao-interest-') || item.id.startsWith('pisao-principal-')) && item.direction === 'credit' && item.amountCents > 0)));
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
  for (const item of rows.privateFinancing ?? []) {
    if (!validFinancialHistoryItem(item) || !item.id.startsWith('pisao-') || seen.has(item.id)) return null;
    seen.add(item.id); items.push(item);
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

export const financialReportPeriods = [
  { value: 'all', label: 'Todos los consultados' },
  { value: '7', label: 'Últimos 7 días' },
  { value: '30', label: 'Últimos 30 días' },
  { value: '90', label: 'Últimos 90 días' },
] as const;
export type FinancialReportPeriod = typeof financialReportPeriods[number]['value'];
export const financialReportKinds = {
  walletCredit: 'Abonos de Wallet',
  walletDebit: 'Cargos de Wallet',
  investmentCredit: 'Liquidaciones de inversión',
  investmentNeutral: 'Participaciones registradas',
  financingCommitted: 'Capital desembolsado a PISÁO',
  financingInterest: 'Intereses pagados por PISÁO',
  financingPrincipal: 'Capital devuelto por PISÁO',
} as const;
type ReportKind = keyof typeof financialReportKinds;
export type FinancialReportGroup = { kind: ReportKind; currency: string; amountCents: bigint; count: number };

const bogotaDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function bogotaReportDate(value: string): string {
  const parts = bogotaDateFormatter.formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(entry => entry.type === type)?.value ?? '';
  return part('year') + '-' + part('month') + '-' + part('day');
}

/** Calendar days in Colombia, inclusive of the server snapshot's date; not a rolling 24-hour window. */
export function filterFinancialReportPeriod(items: DashboardFinancialActivity[], period: FinancialReportPeriod, asOf: string) {
  if (period === 'all') return items;
  const end = bogotaReportDate(asOf);
  const start = new Date(end + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - (Number(period) - 1));
  const lowerBound = start.toISOString().slice(0, 10);
  return items.filter(item => {
    const date = bogotaReportDate(item.date);
    return date >= lowerBound && date <= end;
  });
}

function reportKind(item: DashboardFinancialActivity): ReportKind {
  if (item.category === 'wallet') return item.direction === 'credit' ? 'walletCredit' : 'walletDebit';
  if (item.id.startsWith('pisao-activated-')) return 'financingCommitted';
  if (item.id.startsWith('pisao-interest-')) return 'financingInterest';
  if (item.id.startsWith('pisao-principal-')) return 'financingPrincipal';
  return item.direction === 'credit' ? 'investmentCredit' : 'investmentNeutral';
}

/** Exact integer subtotals by domain, direction and currency, never a combined net balance. */
export function summarizeFinancialReport(items: DashboardFinancialActivity[]): FinancialReportGroup[] {
  const groups = new Map<string, FinancialReportGroup>();
  for (const item of items) {
    const kind = reportKind(item);
    const key = kind + ':' + item.currency;
    const group = groups.get(key) ?? { kind, currency: item.currency, amountCents: BigInt(0), count: 0 };
    group.amountCents += BigInt(item.amountCents);
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => Object.keys(financialReportKinds).indexOf(a.kind) - Object.keys(financialReportKinds).indexOf(b.kind) || a.currency.localeCompare(b.currency));
}

/** The canonical history stores hundredths. Never round subtotal cents through floating point. */
export function formatFinancialReportCents(cents: bigint, grouped = true): string {
  const digits = cents.toString().padStart(3, '0');
  const whole = digits.slice(0, -2);
  return (grouped ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : whole) + ',' + digits.slice(-2);
}

function csvText(value: string): string {
  // Quoting alone does not stop spreadsheet formula evaluation.
  const safe = /^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

/** Export only the filtered, validated read model. No owner, claim or internal identifiers. */
export function serializeFinancialReportCsv(items: DashboardFinancialActivity[], asOf: string, hasMore: boolean, period: FinancialReportPeriod): string {
  const headers = ['Fecha Colombia', 'Fecha UTC', 'Categoría', 'Tipo', 'Concepto', 'Moneda', 'Importe', 'Importe centavos', 'Fecha consulta UTC', 'Periodo', 'Ventana de consulta'];
  const scope = hasMore ? 'Vista limitada: 100 registros recientes; existen anteriores' : 'Registros confirmados consultados (máximo 100)';
  const rows = items.map(item => [
    bogotaReportDate(item.date), new Date(item.date).toISOString(), item.category === 'wallet' ? 'Wallet' : 'Inversiones',
    financialReportKinds[reportKind(item)], item.title, item.currency, formatFinancialReportCents(BigInt(item.amountCents), false),
    String(item.amountCents), new Date(asOf).toISOString(), financialReportPeriods.find(entry => entry.value === period)!.label, scope,
  ]);
  return '\uFEFF' + [headers, ...rows].map(row => row.map(csvText).join(';')).join('\r\n') + '\r\n';
}

export type PisaoPosition = {
  id: string; reference: string; status: 'ACTIVE' | 'COMPLETED'; term: number;
  investedCents: number; outstandingCents: number; principalReturnedCents: number;
  /** Principal reduced by applied CTG Accelerate credit (0185); not a bank payment. */
  principalReducedCents?: number;
  interestPaidCents: number; interestRemainingCents: number; paidCount: number;
  nextDue: { date: string; interestCents: number; principalCents: number } | null;
};
/** Interest registered as paid, summed per calendar day (UTC), ascending. Optional so older payloads still parse. */
export type PisaoInterestPoint = { date: string; cents: number };
export type PisaoPortfolio = { ownerId: string; positions: PisaoPosition[]; investedCents: number; outstandingCents: number; interestPaidCents: number; principalReturnedCents: number; interestRemainingCents: number; interestTimeline?: PisaoInterestPoint[] };
const interestTimelineOf = (events: PisaoInterestPoint[]): PisaoInterestPoint[] => {
  const byDay = new Map<string, number>();
  for (const e of events) byDay.set(e.date, (byDay.get(e.date) ?? 0) + e.cents);
  return [...byDay].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([date, cents]) => ({ date, cents }));
};
type PisaoLoanRow = { id: string; user_id: string; payment_reference: string; status: string; term_months: number; amount_cop: unknown; received_amount_cop: unknown; confirmed_at: string };
type PisaoInstallmentRow = { loan_id: string; month_no: number; due_date: string; interest_cop: unknown; principal_cop: unknown; status: string; paid_at: string | null };
const copCents = (value: unknown) => {
  const cop = safeNonnegativeCents(value);
  return cop === null || !Number.isSafeInteger(cop * 100) ? null : cop * 100;
};
const positionTotals = (positions: PisaoPosition[]) => {
  const keys = ['investedCents', 'outstandingCents', 'interestPaidCents', 'principalReturnedCents', 'interestRemainingCents'] as const;
  const totals = Object.fromEntries(keys.map(k => [k, sumCommittedCapital(positions.map(p => p[k]))])) as Record<typeof keys[number], number | null>;
  if (keys.some(k => totals[k] === null)) return null;
  return totals as Record<typeof keys[number], number>;
};
/** Only confirmed bank receipts and marked-paid installments contribute; no wallet mutation. */
export function buildPisaoPortfolio(loans: PisaoLoanRow[], installments: PisaoInstallmentRow[], ownerId: string, appliedReductionsCop: Readonly<Record<string, unknown>> = {}): { portfolio: PisaoPortfolio; activity: DashboardFinancialActivity[] } | null {
  if (!ownerId || loans.length > 500 || installments.length > 18000) return null;
  const ids = new Set(loans.map(l => l.id));
  if (ids.size !== loans.length || installments.some(i => !ids.has(i.loan_id))) return null;
  const positions: PisaoPosition[] = [], activity: DashboardFinancialActivity[] = [], interestEvents: PisaoInterestPoint[] = [];
  for (const l of loans) {
    const amount = copCents(l.amount_cop);
    if (l.user_id !== ownerId || !l.id || !/^PISAO-[A-Z0-9]{8}$/.test(l.payment_reference) ||
        (l.status !== 'ACTIVE' && l.status !== 'COMPLETED') || ![12,24,36].includes(l.term_months) ||
        amount === null || amount < 10000000 || amount > 10000000000 || amount !== copCents(l.received_amount_cop) ||
        !Number.isFinite(Date.parse(l.confirmed_at))) return null;
    const rows = installments.filter(i => i.loan_id === l.id).sort((a,b) => a.month_no - b.month_no);
    if (rows.length !== l.term_months) return null;
    // Applied acceleration credit lowers the scheduled principal; the original amount must still reconcile.
    const reduced = copCents(appliedReductionsCop[l.id] ?? 0);
    if (reduced === null) return null;
    let principal = 0, principalPaid = 0, interestPaid = 0, interestRemaining = 0, paidCount = 0;
    let nextDue: PisaoPosition['nextDue'] = null;
    const event = (id: string, title: string, amountCents: number, date: string, direction: DashboardFinancialActivity['direction']) =>
      activity.push({ id, category: 'investment', title, amountCents, date, direction, currency: 'COP' });
    event('pisao-activated-' + l.id, 'PISÁO · Mutuo confirmado', amount, l.confirmed_at, 'neutral');
    for (const [index, i] of rows.entries()) {
      const interest = copCents(i.interest_cop), capital = copCents(i.principal_cop);
      if (i.month_no !== index + 1 || interest === null || capital === null || !/^\d{4}-\d{2}-\d{2}$/.test(i.due_date) ||
          !Number.isFinite(Date.parse(i.due_date)) || !['PENDING','PAID'].includes(i.status)) return null;
      principal += capital;
      if (i.status === 'PAID') {
        if (nextDue || !i.paid_at || !Number.isFinite(Date.parse(i.paid_at)) || Date.parse(i.paid_at) < Date.parse(l.confirmed_at)) return null;
        paidCount++; principalPaid += capital; interestPaid += interest;
        if (interest) { event('pisao-interest-' + l.id + '-' + i.month_no, 'PISÁO · Interés pagado', interest, i.paid_at, 'credit'); interestEvents.push({ date: new Date(i.paid_at).toISOString().slice(0, 10), cents: interest }); }
        if (capital) event('pisao-principal-' + l.id + '-' + i.month_no, 'PISÁO · Capital devuelto', capital, i.paid_at, 'credit');
      } else {
        if (i.paid_at !== null) return null;
        interestRemaining += interest;
        nextDue ??= { date: i.due_date, interestCents: interest, principalCents: capital };
      }
      if (![principal,principalPaid,interestPaid,interestRemaining].every(Number.isSafeInteger)) return null;
    }
    if (principal + reduced !== amount || principalPaid + reduced > amount || (l.status === 'COMPLETED') !== (paidCount === l.term_months)) return null;
    positions.push({ id:l.id, reference:l.payment_reference, status:l.status, term:l.term_months, investedCents:amount,
      outstandingCents:amount-principalPaid-reduced, principalReturnedCents:principalPaid, principalReducedCents:reduced, interestPaidCents:interestPaid, interestRemainingCents:interestRemaining, paidCount,nextDue });
  }
  const totals = positionTotals(positions);
  return totals ? { portfolio: { ownerId, positions, ...totals, interestTimeline: interestTimelineOf(interestEvents) }, activity } : null;
}
export function parsePisaoPortfolio(value: unknown, ownerId: string): PisaoPortfolio | null {
  if (!value || typeof value !== 'object') return null;
  const p = value as PisaoPortfolio;
  const cents = (v: unknown) => typeof v === 'number' && safeNonnegativeCents(v) !== null;
  if (p.ownerId !== ownerId || !Array.isArray(p.positions) || p.positions.length > 500 ||
      !p.positions.every(i => i && typeof i.id === 'string' && /^PISAO-[A-Z0-9]{8}$/.test(i.reference) &&
        ['ACTIVE','COMPLETED'].includes(i.status) && [12,24,36].includes(i.term) &&
        [i.investedCents,i.outstandingCents,i.principalReturnedCents,i.principalReducedCents ?? 0,i.interestPaidCents,i.interestRemainingCents,i.paidCount].every(cents) &&
        i.paidCount <= i.term && i.outstandingCents === i.investedCents - i.principalReturnedCents - (i.principalReducedCents ?? 0) &&
        (i.status === 'COMPLETED' ? i.paidCount === i.term && i.outstandingCents === 0 && i.nextDue === null :
          i.paidCount < i.term && !!i.nextDue && typeof i.nextDue.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(i.nextDue.date) &&
          cents(i.nextDue.interestCents) && cents(i.nextDue.principalCents))) ||
      new Set(p.positions.map(i => i.id)).size !== p.positions.length) return null;
  if (p.interestTimeline !== undefined) {
    const t = p.interestTimeline;
    if (!Array.isArray(t) || t.length > 1000 || !t.every((e, n) => e && typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
        Number.isFinite(Date.parse(e.date)) && cents(e.cents) && e.cents > 0 && (n === 0 || t[n - 1].date < e.date))) return null;
    if (sumCommittedCapital(t.map(e => e.cents)) !== p.interestPaidCents) return null;
  }
  const totals = positionTotals(p.positions);
  return totals && Object.entries(totals).every(([k,v]) => p[k as keyof typeof totals] === v) ? p : null;
}

// Shared versioned projection for the virtual branch and CTG Wallet.
// It is not an atomic ledger snapshot, authorization or a spend decision.
export const COP_ACCOUNT_READ_VERSION = 'ctg-cop-account-read-v1' as const;
export const COP_RECENT_POSTED_LIMIT = 5;
type CopPostedItem = { id: string; direction: 'credit' | 'debit'; amountCents: number; occurredAt: string };
export type CopAccountRead = {
  version: typeof COP_ACCOUNT_READ_VERSION;
  ownerId: string;
  asOf: string;
  authority: 'ctg_ledger_v2';
  currency: 'COP';
  availableCents: number;
  reserved: { state: 'not_enabled' };
  recentPosted: CopPostedItem[];
};
type CopAccountExpected = { ownerId: string; asOf: string; availableCents: number };
type CopPostedRow = { id: unknown; user_id: unknown; status: unknown; currency: unknown; direction: unknown; amount_cents: unknown; occurred_at: unknown };
const copRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const exactCopKeys = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
const copDate = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v));
const copPositive = (v: unknown): v is number => typeof v === 'number' && safeNonnegativeCents(v) !== null && v > 0;
const comparePosted = (a: CopPostedItem, b: CopPostedItem) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || (a.id === b.id ? 0 : a.id < b.id ? 1 : -1);

export function parseCopAccountRead(value: unknown, expected: CopAccountExpected): CopAccountRead | null {
  if (!expected.ownerId || !copDate(expected.asOf) || typeof expected.availableCents !== 'number' || safeNonnegativeCents(expected.availableCents) === null ||
      !copRecord(value) || !exactCopKeys(value, ['version','ownerId','asOf','authority','currency','availableCents','reserved','recentPosted']) ||
      value.version !== COP_ACCOUNT_READ_VERSION || value.ownerId !== expected.ownerId || value.asOf !== expected.asOf ||
      value.authority !== 'ctg_ledger_v2' || value.currency !== 'COP' || value.availableCents !== expected.availableCents ||
      !copRecord(value.reserved) || !exactCopKeys(value.reserved, ['state']) || value.reserved.state !== 'not_enabled' ||
      !Array.isArray(value.recentPosted) || value.recentPosted.length > COP_RECENT_POSTED_LIMIT) return null;
  const items: CopPostedItem[] = [];
  const seen = new Set<string>();
  for (const item of value.recentPosted) {
    if (!copRecord(item) || !exactCopKeys(item, ['id','direction','amountCents','occurredAt']) ||
        typeof item.id !== 'string' || !item.id || seen.has(item.id) || (item.direction !== 'credit' && item.direction !== 'debit') ||
        !copPositive(item.amountCents) || !copDate(item.occurredAt)) return null;
    seen.add(item.id);
    items.push({ id: item.id, direction: item.direction, amountCents: item.amountCents, occurredAt: item.occurredAt });
  }
  if (items.some((item, i) => i > 0 && comparePosted(items[i - 1], item) > 0)) return null;
  return { version: COP_ACCOUNT_READ_VERSION, ownerId: expected.ownerId, asOf: expected.asOf, authority: 'ctg_ledger_v2', currency: 'COP',
    availableCents: expected.availableCents, reserved: { state: 'not_enabled' }, recentPosted: items };
}

// Only actual, posted owner COP journal rows. No legacy transaction, pending
// claim, intent, investment return, on-chain value or synthetic hold is money.
export function buildCopAccountRead(expected: CopAccountExpected, rows: CopPostedRow[]): CopAccountRead | null {
  if (!Array.isArray(rows) || rows.length > 20) return null;
  const items: CopPostedItem[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || row.user_id !== expected.ownerId || row.status !== 'posted' || row.currency !== 'COP' ||
        typeof row.id !== 'string' || !row.id || seen.has(row.id) ||
        (row.direction !== 'credit' && row.direction !== 'debit') || !copDate(row.occurred_at)) return null;
    const amount = safeNonnegativeCents(row.amount_cents);
    if (amount === null || amount === 0) return null;
    seen.add(row.id);
    items.push({ id: row.id, direction: row.direction, amountCents: amount, occurredAt: row.occurred_at });
  }
  return parseCopAccountRead({ version: COP_ACCOUNT_READ_VERSION, ownerId: expected.ownerId, asOf: expected.asOf,
    authority: 'ctg_ledger_v2', currency: 'COP', availableCents: expected.availableCents,
    reserved: { state: 'not_enabled' }, recentPosted: items.sort(comparePosted).slice(0, COP_RECENT_POSTED_LIMIT) }, expected);
}

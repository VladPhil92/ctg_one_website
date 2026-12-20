import { bogotaReportDate, safeNonnegativeCents } from './financial-snapshot';

export type PortfolioLot = { id: string; code: string; style: string; capitalCents: number; allocations: number };
export type PortfolioBusiness = { key: 'ctg-craft-beer'; name: string; capitalCents: number; allocations: number; lots: PortfolioLot[] };
export type PortfolioSnapshot = { ownerId: string; asOf: string; businesses: PortfolioBusiness[]; tracking: { state: 'error' } | { state: 'ready'; groups: PortfolioTrackingGroup[] } };

export type PortfolioAllocation = {
  id: string; participant_user_id: string | null; is_ctg_internal: boolean;
  lot_id: string; capital_committed_cents: number | string;
  lot: { code: string; beer_style: string } | null;
};

// This read model covers the Craft Beer funding ledger. Other offerings need
// their own verified allocation sources before they can be included.
export function buildPortfolio(rows: PortfolioAllocation[], owner: string): PortfolioBusiness[] | null {
  const lots = new Map<string, PortfolioLot>();
  const seen = new Set<string>();
  let total = 0;
  for (const row of rows) {
    const cents = safeNonnegativeCents(row.capital_committed_cents);
    if (!row.id || !row.lot_id || row.participant_user_id !== owner || row.is_ctg_internal !== false ||
        seen.has(row.id) || cents === null || !row.lot || typeof row.lot.code !== 'string' ||
        typeof row.lot.beer_style !== 'string' || !Number.isSafeInteger(total + cents)) return null;
    seen.add(row.id);
    total += cents;
    const lot = lots.get(row.lot_id) ?? { id: row.lot_id, code: row.lot.code, style: row.lot.beer_style, capitalCents: 0, allocations: 0 };
    if (lot.code !== row.lot.code || lot.style !== row.lot.beer_style) return null;
    lot.capitalCents += cents;
    lot.allocations += 1;
    lots.set(row.lot_id, lot);
  }
  if (!rows.length) return [];
  return [{ key: 'ctg-craft-beer', name: 'CTG Craft Beer', capitalCents: total,
    allocations: rows.length, lots: [...lots.values()].sort((a, b) => b.capitalCents - a.capitalCents || a.code.localeCompare(b.code)) }];
}

export function isPortfolioSnapshot(value: unknown, owner: string): value is PortfolioSnapshot {
  if (!value || typeof value !== 'object') return false;
  const s = value as PortfolioSnapshot;
  const amount = (n: unknown) => typeof n === 'number' && safeNonnegativeCents(n) !== null;
  if (s.ownerId !== owner || typeof s.asOf !== 'string' || !Number.isFinite(Date.parse(s.asOf)) ||
      !Array.isArray(s.businesses) || s.businesses.length > 1 || !s.tracking) return false;
  const lots = new Map<string, PortfolioLot>();
  for (const b of s.businesses) {
    if (!b || b.key !== 'ctg-craft-beer' || typeof b.name !== 'string' || !amount(b.capitalCents) || !amount(b.allocations) ||
        !Array.isArray(b.lots) || b.lots.length === 0 || b.lots.length > 10_000) return false;
    let total = 0;
    let count = 0;
    for (const l of b.lots) {
      if (!l || typeof l.id !== 'string' || !l.id || lots.has(l.id) || typeof l.code !== 'string' ||
          typeof l.style !== 'string' || !amount(l.capitalCents) || !amount(l.allocations) || l.allocations < 1) return false;
      lots.set(l.id, l);
      total += l.capitalCents;
      count += l.allocations;
    }
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(count) || total !== b.capitalCents || count !== b.allocations) return false;
  }
  if (s.tracking.state === 'error') return true;
  if (s.tracking.state !== 'ready' || !Array.isArray(s.tracking.groups) || s.tracking.groups.length > lots.size + 1) return false;
  const allowedMonths = new Set(portfolioTrackingMonths(s.asOf));
  const seen = new Set<string | null>();
  let settlementTotal = 0;
  let settlementCount = 0;
  for (const g of s.tracking.groups) {
    if (!g || (g.lotId !== null && (typeof g.lotId !== 'string' || !lots.has(g.lotId))) || seen.has(g.lotId) ||
        !amount(g.capitalCents) || !amount(g.settlementCents) || !amount(g.settlementCount) ||
        (g.settlementCount === 0) !== (g.settlementCents === 0) ||
        g.capitalCents !== (g.lotId === null ? 0 : lots.get(g.lotId)!.capitalCents) ||
        (g.lotId === null && g.settlementCount === 0) ||
        !Array.isArray(g.months) || g.months.length > 12) return false;
    seen.add(g.lotId);
    const months = new Set<string>();
    let monthlyCapital = 0;
    let monthlySettlements = 0;
    for (const m of g.months) {
      if (!m || !allowedMonths.has(m.month) || months.has(m.month) || !amount(m.capitalCents) || !amount(m.settlementCents)) return false;
      months.add(m.month);
      monthlyCapital += m.capitalCents;
      monthlySettlements += m.settlementCents;
    }
    if (!Number.isSafeInteger(monthlyCapital) || !Number.isSafeInteger(monthlySettlements) ||
        monthlyCapital > g.capitalCents || monthlySettlements > g.settlementCents) return false;
    settlementTotal += g.settlementCents;
    settlementCount += g.settlementCount;
  }
  return Number.isSafeInteger(settlementTotal) && Number.isSafeInteger(settlementCount) &&
    [...lots.keys()].every(id => seen.has(id));
}

export function parsePortfolioSnapshot(value: unknown, owner: string): PortfolioSnapshot | null {
  return isPortfolioSnapshot(value, owner) ? value : null;
}

export function normalizePortfolioSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export type PortfolioTrackingAllocation = PortfolioAllocation & { created_at: string };
export type PortfolioSettlement = {
  id: string; participant_user_id: string; lot_id: string | null; allocation_id: string | null;
  entry_type: string; amount_cents: number | string; created_at: string;
};
export type PortfolioTrackingMonth = { month: string; capitalCents: number; settlementCents: number };
export type PortfolioTrackingGroup = {
  lotId: string | null; capitalCents: number; settlementCents: number; settlementCount: number; months: PortfolioTrackingMonth[];
};

export function portfolioTrackingMonths(asOf: string): string[] {
  const date = new Date(bogotaReportDate(asOf).slice(0, 7) + '-01T00:00:00Z');
  return Array.from({ length: 12 }, (_, i) => {
    const month = new Date(date);
    month.setUTCMonth(month.getUTCMonth() - (11 - i));
    return month.toISOString().slice(0, 7);
  });
}

/** Positive settlement ledger entries are cash credits, not profit or net balance. */
export function buildPortfolioTracking(allocations: PortfolioTrackingAllocation[], settlements: PortfolioSettlement[], owner: string, asOf: string): PortfolioTrackingGroup[] | null {
  const businesses = buildPortfolio(allocations, owner);
  if (!businesses || !Number.isFinite(Date.parse(asOf)) || allocations.length > 10_000 || settlements.length > 10_000) return null;
  const months = new Set(portfolioTrackingMonths(asOf));
  const groups = new Map<string | null, PortfolioTrackingGroup>();
  const allocationLots = new Map<string, string>();
  for (const lot of businesses.flatMap(b => b.lots)) groups.set(lot.id, {
    lotId: lot.id, capitalCents: lot.capitalCents, settlementCents: 0, settlementCount: 0, months: [],
  });
  const addMonth = (group: PortfolioTrackingGroup, date: string, field: 'capitalCents' | 'settlementCents', cents: number) => {
    if (typeof date !== 'string' || !Number.isFinite(Date.parse(date)) || Date.parse(date) > Date.parse(asOf)) return false;
    const month = bogotaReportDate(date).slice(0, 7);
    if (!months.has(month) || cents === 0) return true;
    let item = group.months.find(entry => entry.month === month);
    if (!item) { item = { month, capitalCents: 0, settlementCents: 0 }; group.months.push(item); }
    if (!Number.isSafeInteger(item[field] + cents)) return false;
    item[field] += cents;
    return true;
  };
  for (const a of allocations) {
    allocationLots.set(a.id, a.lot_id);
    if (!addMonth(groups.get(a.lot_id)!, a.created_at, 'capitalCents', safeNonnegativeCents(a.capital_committed_cents)!)) return null;
  }
  const seen = new Set<string>();
  let total = 0;
  for (const s of settlements) {
    const cents = safeNonnegativeCents(s.amount_cents);
    if (typeof s.id !== 'string' || !s.id || seen.has(s.id) || s.participant_user_id !== owner || s.entry_type !== 'SETTLEMENT_CREDIT' ||
        cents === null || cents === 0 || !Number.isSafeInteger(total + cents) ||
        (s.lot_id !== null && (typeof s.lot_id !== 'string' || !s.lot_id)) ||
        (s.allocation_id !== null && (typeof s.allocation_id !== 'string' || !s.allocation_id))) return null;
    seen.add(s.id);
    total += cents;
    const allocationLot = s.allocation_id ? allocationLots.get(s.allocation_id) : undefined;
    if (allocationLot && s.lot_id && allocationLot !== s.lot_id) return null;
    const candidate = allocationLot ?? s.lot_id;
    // An unmatched allocation reference cannot safely be attributed to a lot, even if one is named.
    const lotId = candidate && groups.has(candidate) && (!s.allocation_id || allocationLot) ? candidate : null;
    const group = groups.get(lotId) ?? { lotId, capitalCents: 0, settlementCents: 0, settlementCount: 0, months: [] };
    group.settlementCents += cents;
    group.settlementCount += 1;
    if (!addMonth(group, s.created_at, 'settlementCents', cents)) return null;
    groups.set(lotId, group);
  }
  return [...groups.values()].map(g => ({ ...g, months: g.months.sort((a, b) => a.month.localeCompare(b.month)) }));
}

export function summarizePortfolioTracking(groups: PortfolioTrackingGroup[], selection: string, asOf: string) {
  const selected = selection === 'all' ? groups : groups.filter(g => g.lotId === (selection === 'unlinked' ? null : selection));
  const months = portfolioTrackingMonths(asOf).map(month => ({ month, capitalCents: 0, settlementCents: 0 }));
  let capitalCents = 0;
  let settlementCents = 0;
  let settlementCount = 0;
  for (const group of selected) {
    capitalCents += group.capitalCents;
    settlementCents += group.settlementCents;
    settlementCount += group.settlementCount;
    for (const item of group.months) {
      const month = months.find(m => m.month === item.month)!;
      month.capitalCents += item.capitalCents;
      month.settlementCents += item.settlementCents;
    }
  }
  return { capitalCents, settlementCents, settlementCount, months };
}

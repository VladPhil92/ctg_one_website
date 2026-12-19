import { safeNonnegativeCents } from './financial-snapshot';

export type PortfolioLot = { id: string; code: string; style: string; capitalCents: number; allocations: number };
export type PortfolioBusiness = { key: 'ctg-craft-beer'; name: string; capitalCents: number; allocations: number; lots: PortfolioLot[] };
export type PortfolioSnapshot = { ownerId: string; asOf: string; businesses: PortfolioBusiness[] };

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
  return s.ownerId === owner && typeof s.asOf === 'string' && Number.isFinite(Date.parse(s.asOf)) &&
    Array.isArray(s.businesses) && s.businesses.every(b => b && b.key === 'ctg-craft-beer' &&
      typeof b.name === 'string' && amount(b.capitalCents) && amount(b.allocations) && Array.isArray(b.lots) &&
      b.lots.every(l => l && typeof l.id === 'string' && typeof l.code === 'string' &&
        typeof l.style === 'string' && amount(l.capitalCents) && amount(l.allocations)));
}

export function normalizePortfolioSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

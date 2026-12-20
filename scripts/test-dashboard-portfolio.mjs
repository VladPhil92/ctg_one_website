import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const transpile = source => ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const dataUrl = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const financial = transpile(await readFile('src/lib/account/financial-snapshot.ts', 'utf8'));
const portfolio = transpile(await readFile('src/lib/account/portfolio.ts', 'utf8'))
  .replace('./financial-snapshot', dataUrl(financial));
const { buildPortfolio, isPortfolioSnapshot, normalizePortfolioSearch, buildPortfolioTracking, summarizePortfolioTracking, portfolioTrackingMonths, parsePortfolioSnapshot } = await import(dataUrl(portfolio));
const row = { id: 'a', participant_user_id: 'owner', is_ctg_internal: false, lot_id: 'lot',
  capital_committed_cents: 100, lot: { code: 'L-1', beer_style: 'Porter' } };
const businesses = buildPortfolio([row, { ...row, id: 'b', capital_committed_cents: 200 }], 'owner');
assert.equal(businesses[0].capitalCents, 300);
assert.equal(businesses[0].lots.length, 1);
assert.equal(businesses[0].lots[0].allocations, 2);
assert.equal(buildPortfolio([row, row], 'owner'), null);
assert.equal(buildPortfolio([row], 'other'), null);
assert.equal(buildPortfolio([{ ...row, is_ctg_internal: true }], 'owner'), null);
assert.equal(buildPortfolio([{ ...row, capital_committed_cents: -1 }], 'owner'), null);
assert.deepEqual(buildPortfolio([], 'owner'), []);
const snapshot = { ownerId: 'owner', asOf: new Date().toISOString(), businesses, tracking: { state: "error" } };
assert.equal(isPortfolioSnapshot(snapshot, 'owner'), true);
assert.equal(isPortfolioSnapshot(snapshot, 'other'), false);
console.log('Dashboard consolidated portfolio: PASS');

assert.equal(normalizePortfolioSearch('L-001'), 'l-001');
assert.notEqual(normalizePortfolioSearch('L-001'), normalizePortfolioSearch('L-002'));
assert.equal(normalizePortfolioSearch('Cervezá'), 'cerveza');

const asOf = '2026-12-20T03:00:00Z';
const allocations = [
  { ...row, created_at: '2026-12-01T04:59:00Z' },
  { ...row, id: 'b', capital_committed_cents: 200, created_at: '2026-12-01T05:00:00Z' },
];
const credit = { id: 'c1', participant_user_id: 'owner', lot_id: 'lot', allocation_id: 'a',
  entry_type: 'SETTLEMENT_CREDIT', amount_cents: 40, created_at: '2026-12-02T12:00:00Z' };
const credits = [credit, { ...credit, id: 'c2', amount_cents: 20, allocation_id: 'unknown' },
  { ...credit, id: 'c3', amount_cents: 10, lot_id: null, allocation_id: null },
  { ...credit, id: 'c4', amount_cents: 15, lot_id: null, created_at: '2025-11-01T12:00:00Z' }];
const groups = buildPortfolioTracking(allocations, credits, 'owner', asOf);
assert.ok(groups);
assert.deepEqual(portfolioTrackingMonths(asOf), Array.from({length: 12}, (_, i) => '2026-' + String(i + 1).padStart(2, '0')));
const all = summarizePortfolioTracking(groups, 'all', asOf);
assert.equal(all.capitalCents, 300);
assert.equal(all.settlementCents, 85);
assert.equal(all.settlementCount, 4);
assert.deepEqual(all.months.slice(-2), [
  { month: '2026-11', capitalCents: 100, settlementCents: 0 },
  { month: '2026-12', capitalCents: 200, settlementCents: 70 },
]);
assert.equal(summarizePortfolioTracking(groups, 'lot', asOf).settlementCents, 55);
assert.equal(summarizePortfolioTracking(groups, 'unlinked', asOf).settlementCents, 30);
const tracked = { ...snapshot, asOf, tracking: { state: 'ready', groups } };
assert.equal(parsePortfolioSnapshot(tracked, 'owner'), tracked);
assert.equal(parsePortfolioSnapshot(tracked, 'other'), null);
assert.equal(parsePortfolioSnapshot({ ...tracked, tracking: { state: 'ready', groups: [] } }, 'owner'), null);
assert.equal(parsePortfolioSnapshot({ ...tracked, tracking: { state: 'ready', groups: [...groups, groups[0]] } }, 'owner'), null);
assert.equal(parsePortfolioSnapshot({ ...tracked, tracking: { state: 'ready', groups: [{ ...groups[0], capitalCents: 301 }, groups[1]] } }, 'owner'), null);
for (const bad of [
  [credit, credit], [{ ...credit, participant_user_id: 'other' }], [{ ...credit, entry_type: 'OTHER' }],
  [{ ...credit, lot_id: 'different' }], [{ ...credit, amount_cents: 0 }],
  [{ ...credit, created_at: '2026-12-21T00:00:00Z' }],
  [{ ...credit, amount_cents: Number.MAX_SAFE_INTEGER }, { ...credit, id: 'overflow' }],
]) assert.equal(buildPortfolioTracking(allocations, bad, 'owner', asOf), null);
assert.deepEqual(buildPortfolioTracking([], [], 'owner', asOf), []);
console.log('Portfolio tracking: PASS');

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [source, route, hook, dashboard] = await Promise.all([
  read('src/lib/account/financial-snapshot.ts'),
  read('src/app/api/dashboard/financial/route.ts'),
  read('src/hooks/useDashboardFinancial.ts'),
  read('src/components/dashboard/InvestorDashboard.tsx'),
]);
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { safeNonnegativeCents, sumCommittedCapital, mergeFinancialActivity, isDashboardFinancialSnapshot, buildFinancialHistory, parseFinancialHistory, filterFinancialHistory, bogotaReportDate, filterFinancialReportPeriod, summarizeFinancialReport, formatFinancialReportCents, serializeFinancialReportCsv } =
  await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
assert.equal(safeNonnegativeCents('123'), 123);
for (const bad of [-1, 1.1, '', '1e5', null, Number.MAX_SAFE_INTEGER + 1]) assert.equal(safeNonnegativeCents(bad), null);
assert.equal(sumCommittedCapital([100, '200']), 300);
assert.equal(sumCommittedCapital([Number.MAX_SAFE_INTEGER, 1]), null);
const base = {
  version: 'dashboard-financial-v1', ownerId: 'user-1', asOf: '2026-12-18T12:00:00Z',
  wallet: { state: 'ready', data: { currency: 'COP', availableCents: 100 } },
  investment: { state: 'ready', data: { committedCents: 0, allocationCount: 0 } },
  activity: { state: 'ready', data: [] },
};
assert.equal(isDashboardFinancialSnapshot(base), true);
assert.equal(isDashboardFinancialSnapshot({ ...base, wallet: { state: 'ready', data: null } }), true);
assert.equal(isDashboardFinancialSnapshot({ ...base, activity: { state: 'error' } }), true);
assert.equal(isDashboardFinancialSnapshot({ ...base, wallet: { state: 'ready', data: { currency: 'COP', availableCents: -1 } } }), false);
assert.equal(isDashboardFinancialSnapshot({ ...base, ownerId: '' }), false);
assert.equal(isDashboardFinancialSnapshot({ ...base, activity: { state: 'ready', data: [null] } }), false);
const items = Array.from({ length: 7 }, (_, i) => ({ id: String(i), date: '2026-12-0' + (i + 1) + 'T00:00:00Z' }));
assert.deepEqual(mergeFinancialActivity(items).map(x => x.id), ['6', '5', '4', '3', '2']);
assert.match(route, /createAuthenticatedRequestContext\(request\)/);
assert.match(route, /wallet_balance_compatibility_v2/);
assert.match(route, /\.eq\('participant_user_id', userId\)/);
assert.doesNotMatch(route, /createAdminClient|SERVICE_ROLE_KEY/);
assert.match(route, /private, no-store/);
assert.match(hook, /data\.ownerId !== userId/);
assert.match(hook, /request\.signal\.aborted/);
assert.doesNotMatch(dashboard, /useWallet\(|useInvestmentSummary\(|useAccountTransactions\(/);
console.log('Dashboard financial snapshot: PASS');

const date = '2026-12-20T10:00:00Z';
const owner = 'user-1';
const ledger = { id: '1', user_id: owner, status: 'posted', currency: 'COP', amount_cents: '15000', direction: 'debit', occurred_at: date };
const credit = { id: '1', participant_user_id: owner, entry_type: 'SETTLEMENT_CREDIT', amount_cents: 23000, created_at: date };
const allocation = { id: '1', participant_user_id: owner, is_ctg_internal: false, capital_committed_cents: 420000, created_at: date, lot: { beer_style: 'Porter' } };
const rows = { ledger: [ledger], credits: [credit], allocations: [allocation] };
const history = buildFinancialHistory(rows, owner, date);
assert.equal(history.items.length, 3);
assert.deepEqual(history.items.map(x => x.id), ['wallet-1', 'credit-1', 'allocation-1']);
assert.equal(history.items.find(x => x.id === 'allocation-1').direction, 'neutral');
assert.equal(history.items.find(x => x.id === 'wallet-1').amountCents, 15000);
assert.deepEqual(parseFinancialHistory(history, owner), history);
assert.equal(parseFinancialHistory(history, 'other'), null);
assert.equal(parseFinancialHistory({ ...history, hasMore: true }, owner), null);
assert.equal(parseFinancialHistory({ ...history, items: [history.items[0], history.items[0]] }, owner), null);
assert.equal(parseFinancialHistory({ ...history, items: [{ ...history.items[0], direction: 'neutral' }] }, owner), null);
assert.equal(filterFinancialHistory(history.items, 'investment', 'credit', 'liquidacion').length, 1);
assert.equal(filterFinancialHistory(history.items, 'wallet', 'credit', '').length, 0);
assert.equal(filterFinancialHistory(history.items, 'investment', 'neutral', 'porter').length, 1);
for (const invalid of [
  { ...rows, ledger: [{ ...ledger, user_id: 'other' }] },
  { ...rows, ledger: [{ ...ledger, status: 'pending' }] },
  { ...rows, ledger: [ledger, ledger] },
  { ...rows, credits: [{ ...credit, entry_type: 'OTHER' }] },
  { ...rows, credits: [{ ...credit, amount_cents: 0 }] },
  { ...rows, allocations: [{ ...allocation, participant_user_id: 'other' }] },
  { ...rows, allocations: [{ ...allocation, is_ctg_internal: true }] },
]) assert.equal(buildFinancialHistory(invalid, owner, date), null);
const many = Array.from({ length: 101 }, (_, i) => ({ ...ledger, id: String(i), occurred_at: new Date(Date.parse(date) + i * 1000).toISOString() }));
const bounded = buildFinancialHistory({ ledger: many, credits: [], allocations: [] }, owner, date);
assert.equal(bounded.items.length, 100);
assert.equal(bounded.hasMore, true);
assert.equal(bounded.items[0].id, 'wallet-100');
assert.equal(bounded.items.at(-1).id, 'wallet-1');
assert.equal(buildFinancialHistory({ ledger: [...many.slice(0, 100), { ...many[100], user_id: 'other' }], credits: [], allocations: [] }, owner, date), null);
const activityRoute = await read('src/app/api/dashboard/activity/route.ts');
assert.match(activityRoute, /createAuthenticatedRequestContext\(request\)/);
assert.match(activityRoute, /wallet_ledger_activity_v2/);
assert.match(activityRoute, /\.eq\('user_id', userId\)\.eq\('status', 'posted'\)/);
assert.match(activityRoute, /\.eq\('participant_user_id', userId\)\.eq\('is_ctg_internal', false\)/);
assert.doesNotMatch(activityRoute, /createAdminClient|SERVICE_ROLE_KEY|\.from\('transactions'\)/);
assert.match(activityRoute, /private, no-store/);
console.log('Canonical financial history: PASS');

const reportDate = '2026-12-20T03:00:00Z'; // still Dec 19 in Colombia
assert.equal(bogotaReportDate(reportDate), '2026-12-19');
const reportRows = [
  { ...history.items[0], id: 'wallet-start', date: '2026-12-13T05:00:00Z', amountCents: 111 },
  { ...history.items[0], id: 'wallet-outside', date: '2026-12-13T04:59:59Z' },
  { ...history.items[1], id: 'credit-today', date: '2026-12-20T03:00:00Z', amountCents: 222 },
  { ...history.items[2], id: 'allocation-future', date: '2026-12-20T05:01:00Z' },
];
assert.deepEqual(filterFinancialReportPeriod(reportRows, '7', reportDate).map(x => x.id), ['wallet-start', 'credit-today']);
assert.equal(filterFinancialReportPeriod(reportRows, 'all', reportDate).length, 4);
assert.equal(filterFinancialReportPeriod(reportRows, '30', reportDate).length, 3);
const reportGroups = summarizeFinancialReport([
  ...history.items, { ...history.items[0], id: 'wallet-usd', currency: 'USD', amountCents: 1 },
  { ...history.items[0], id: 'wallet-big', amountCents: Number.MAX_SAFE_INTEGER },
]);
assert.equal(reportGroups.length, 4);
assert.equal(reportGroups.find(x => x.kind === 'walletDebit' && x.currency === 'COP').amountCents, BigInt(Number.MAX_SAFE_INTEGER) + BigInt(15000));
assert.equal(reportGroups.find(x => x.kind === 'investmentNeutral').amountCents, BigInt(420000));
assert.equal(formatFinancialReportCents(BigInt('9007199254755991')), '90.071.992.547.559,91');
assert.equal(formatFinancialReportCents(BigInt(1)), '0,01');
assert.equal(formatFinancialReportCents(BigInt(123456), false), '1234,56');
const hostile = { ...history.items[0], title: '  =HYPERLINK("example";"click")', amountCents: 12345 };
const csv = serializeFinancialReportCsv([hostile], reportDate, true, '7');
assert.ok(csv.startsWith('﻿"Fecha Colombia";'));
assert.ok(csv.includes("'  =HYPERLINK"));
assert.ok(csv.includes('""example""'));
assert.ok(csv.includes('"123,45";"12345"'));
assert.ok(csv.includes('Vista limitada: 100 registros recientes'));
assert.ok(csv.includes('Últimos 7 días'));
assert.ok(!csv.includes(hostile.id));
assert.ok(!csv.includes(owner));
assert.ok(csv.endsWith('\r\n'));
for (const title of ['+1', '-1', '@SUM(1)', '\tfoo', '＝SUM(1)']) {
  assert.ok(serializeFinancialReportCsv([{ ...hostile, title }], reportDate, false, 'all').includes('"' + "'" + title));
}
console.log('Financial report periods, exact subtotals, CSV: PASS');

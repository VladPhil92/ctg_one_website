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
const { safeNonnegativeCents, sumCommittedCapital, mergeFinancialActivity, isDashboardFinancialSnapshot } =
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

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [source, dashboard, educationHook] = await Promise.all([
  read('src/lib/account/dashboard-shortcuts.ts'),
  read('src/components/dashboard/InvestorDashboard.tsx'),
  read('src/hooks/useEducationActivationSummary.ts'),
]);
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { buildDashboardShortcuts, safeLearningPath } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const base = {
  kyc: 'verified', walletState: 'ready', hasWallet: true, investmentState: 'ready', allocationCount: 0,
  education: { state: 'ready', activeEntitlements: 0, activeLearning: 0, pendingOrders: 0, topLearning: null },
};
const cards = input => buildDashboardShortcuts({ ...base, ...input });
assert.equal(cards({}).find(x => x.key === 'rewards').href, '/dashboard/rewards');
assert.match(cards({}).find(x => x.key === 'rewards').detail, /no monetarios.*aún no activos/);
assert.equal(cards({ kyc: 'rejected' })[0].key, 'identity');
assert.equal(cards({ allocationCount: 2 })[0].key, 'investment');
assert.equal(cards({ allocationCount: 2 })[0].href, '/inversion/app');
const learning = { title: 'Curso', progressPercent: 35, continuePath: '/dashboard/educacion/curso-1' };
const result = cards({ education: { ...base.education, topLearning: learning } });
assert.equal(result[0].key, 'education');
assert.equal(result[0].href, learning.continuePath);
assert.equal(cards({ walletState: 'error', investmentState: 'error' }).find(x => x.key === 'wallet').detail, 'Estado sin confirmar');
assert.equal(cards({ investmentState: 'error', allocationCount: 20 }).find(x => x.key === 'investment').href, '/dashboard/invertir');
for (const unsafe of ['https://evil.example', '//evil.example', '/\\\\evil.example', '/dashboard/educacion/../admin']) {
  assert.equal(safeLearningPath(unsafe), '/dashboard/educacion');
}
assert.match(dashboard, /buildDashboardShortcuts/);
assert.match(dashboard, /<DashboardShortcuts shortcuts=\{shortcuts\}/);
assert.match(educationHook, /request\.signal\.aborted/);
assert.match(educationHook, /result\.owner === userId/);
console.log('Dashboard contextual shortcuts: PASS');

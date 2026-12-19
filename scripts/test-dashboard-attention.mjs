import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const source = await read('src/lib/account/dashboard-attention.ts');
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { buildDashboardAttention } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const base = { kyc: 'verified', financialState: 'ready', education: { state: 'ready', pendingOrders: 0 } };
assert.deepEqual(buildDashboardAttention(base), []);
assert.equal(buildDashboardAttention({ ...base, kyc: 'rejected' })[0].href, '/dashboard/kyc');
assert.equal(buildDashboardAttention({ ...base, kyc: 'pending' })[0].priority, 'info');
assert.equal(buildDashboardAttention({ ...base, kyc: null }).length, 0);
assert.equal(buildDashboardAttention({ ...base, education: { state: 'error', pendingOrders: 4 } }).some(x => x.key === 'education'), false);
assert.deepEqual(buildDashboardAttention({ ...base, kyc: 'not_submitted', financialState: 'error', education: { state: 'ready', pendingOrders: 2 } }).map(x => x.key), ['identity', 'education', 'sync']);
assert.match(await read('src/components/dashboard/InvestorDashboard.tsx'), /<DashboardAttentionPanel items=\{attention\}/);
console.log('Dashboard account attention: PASS');

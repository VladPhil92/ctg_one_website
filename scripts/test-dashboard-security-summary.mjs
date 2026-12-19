import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [source, route, component, dashboard] = await Promise.all([
  read('src/lib/account/security-summary.ts'),
  read('src/app/api/dashboard/security/route.ts'),
  read('src/components/dashboard/DashboardSecurityOverview.tsx'),
  read('src/components/dashboard/InvestorDashboard.tsx'),
]);
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { isSecuritySummary, identitySecurityLabel } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const valid = { ownerId: 'user-1', identity: 'verified', mfa: 'enabled', session: 'aal2' };
assert.equal(isSecuritySummary(valid), true);
assert.equal(isSecuritySummary({ ...valid, mfa: 'unknown' }), true);
for (const invalid of [null, {}, { ...valid, ownerId: '' }, { ...valid, session: 'aal3' }, { ...valid, identity: 'admin' }]) {
  assert.equal(isSecuritySummary(invalid), false);
}
assert.equal(identitySecurityLabel('unknown'), 'Estado no disponible');
assert.equal(identitySecurityLabel('pending'), 'Verificación en revisión');
assert.match(route, /createAuthenticatedRequestContext\(request\)/);
assert.match(route, /auth\.transport !== 'cookie'/);
assert.match(route, /private, no-store/);
assert.match(route, /factor\.status === 'verified'/);
assert.doesNotMatch(route, /createAdminClient|SERVICE_ROLE_KEY|secret|qr_code/);
assert.match(component, /data\.ownerId !== userId/);
assert.match(component, /controller\.signal\.aborted/);
assert.match(dashboard, /<DashboardSecurityOverview userId=\{userId\}/);
console.log('Dashboard security summary: PASS');

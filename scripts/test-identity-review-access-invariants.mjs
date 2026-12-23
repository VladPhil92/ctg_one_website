import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [policy, middleware, nav, approve, reject] = await Promise.all([
  read('src/lib/auth/identity-review-access.ts'),
  read('src/lib/supabase/middleware.ts'),
  read('src/components/admin/AdminNav.tsx').then(async nav => nav + await read('src/lib/admin/sections.ts')),
  read('src/app/api/admin/kyc/[id]/approve/route.ts'),
  read('src/app/api/admin/kyc/[id]/reject/route.ts'),
]);

const out = ts.transpileModule(policy, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const exports = {};
vm.runInNewContext(out.outputText, { exports }, { timeout: 2000 });
assert.deepEqual([...exports.IDENTITY_REVIEW_ROLES].sort(), ['AUDITOR', 'FINANCE_ADMIN', 'SUPER_ADMIN']);
assert.deepEqual([...exports.IDENTITY_REVIEW_ROUTE_PREFIXES], ['/admin/usuarios', '/admin/kyc', '/admin/depositos']);
for (const role of ['SUPER_ADMIN', 'FINANCE_ADMIN', 'AUDITOR']) assert.equal(exports.canAccessIdentityReview(role), true, role);
for (const role of ['PRODUCTION_MANAGER', 'INVENTORY_MANAGER', 'SALES_MANAGER', 'PARTICIPANT', null, undefined, '', 'super_admin', {}]) {
  assert.equal(exports.canAccessIdentityReview(role), false, String(role));
}

// Middleware gate and menu are driven by the same policy.
assert.match(middleware, /IDENTITY_REVIEW_ROUTE_PREFIXES\.map\(prefix => \(\{ prefix, roles:\[\.\.\.IDENTITY_REVIEW_ROLES\]/);
for (const [href, label] of [['/admin/usuarios', 'Usuarios'], ['/admin/kyc', 'KYC'], ['/admin/depositos', 'Depósitos']]) {
  assert.ok(nav.includes(`{ href: '${href}', label: '${label}', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] }`), `${href} menu entry must be role-restricted.`);
}

// KYC review endpoints must not rely on the page gate alone (direct POST).
const reviewer = await read('src/lib/auth/identity-recovery.ts');
const account = await read('src/lib/auth/account-security.ts');
assert.match(account, /auth\.getUser\(\)/);
assert.match(reviewer, /rpc\('is_admin'\)/);
assert.match(reviewer, /rpc\('get_investment_role'\)/);
assert.match(reviewer, /canAccessIdentityReview\(role.data\)/);
assert.match(reviewer, /currentLevel !== 'aal2'/);
for (const [name, source] of [['approve', approve], ['reject', reject]]) {
  assert.match(source, /identityRecoveryReviewer\(\)/, `${name} must require the shared MFA reviewer policy.`);
  assert.ok(source.indexOf('identityRecoveryReviewer()') < source.indexOf('createAdminClient()'), `${name} must authorize before using the service-role client.`);
}
console.log('Identity review access invariants: PASS');

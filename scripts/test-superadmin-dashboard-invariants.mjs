import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [policy, personalPage, personalUi, adminNav, middleware, rolesLayout, rolesUi, migration, version] = await Promise.all([
  read('src/lib/auth/dashboard-access.ts'),
  read('src/app/dashboard/page.tsx'),
  read('src/components/dashboard/InvestorDashboard.tsx'),
  read('src/components/admin/AdminNav.tsx').then(async nav => nav + await read('src/lib/admin/sections.ts')),
  read('src/lib/supabase/middleware.ts'),
  read('src/app/admin/roles/layout.tsx'),
  read('src/app/admin/roles/page.tsx'),
  read('supabase/migrations/20261217205933_0161_ctg_superadmin_owner_guard.sql'),
  read('src/lib/observability/schema-version.ts'),
]);

const out = ts.transpileModule(policy, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
assert.equal(out.diagnostics?.length ?? 0, 0);
const exports = {};
vm.runInNewContext(out.outputText, { exports }, { timeout: 2000 });
const entry = exports.resolveDashboardAdminEntry;
for (const [globalRole, investmentRole, expected] of [
  ['admin', 'SUPER_ADMIN', 'superadmin'],
  ['admin', 'FINANCE_ADMIN', 'admin'],
  ['user', 'SUPER_ADMIN', null],
  ['user', 'PARTICIPANT', null],
  [null, 'SUPER_ADMIN', null],
  ['user', null, null],
  [undefined, undefined, null],
]) assert.equal(entry(globalRole, investmentRole), expected);

assert.match(personalPage, /auth\.getUser\(\)/);
assert.match(personalPage, /\.eq\('id', user\.id\)/);
assert.match(personalPage, /\.eq\('user_id', user\.id\)/);
assert.match(personalPage, /profileError \|\| investmentRoleError/);
assert.doesNotMatch(personalPage, /redirect\('\/admin'\)/, 'An admin may always explicitly open the personal dashboard.');
assert.match(personalUi, /adminUserId === userId/);
assert.match(personalUi, /adminAccess \? \(/);
assert.match(personalUi, /href="\/admin"/);
assert.match(adminNav, /href="\/dashboard"/);
assert.doesNotMatch(personalUi, /set_investment_user_role|updateUser\(|localStorage.*role/);
for (const prefix of ['/admin/system-health','/admin/analytics','/admin/rewards','/admin/worldmakers','/admin/roles','/admin/finance/crypto-address-pool']) {
  assert.ok(middleware.includes(`prefix:'${prefix}', roles:['SUPER_ADMIN']`));
}
assert.match(rolesLayout, /auth\.getUser\(\)/);
assert.match(rolesLayout, /investment\.data\?\.investment_role !== 'SUPER_ADMIN'/);
assert.match(rolesUi, /row\.investment_role==='SUPER_ADMIN'\|\|role==='SUPER_ADMIN'/);
assert.match(rolesUi, /const ASSIGNABLE_ROLES:Role\[\]=\['FINANCE_ADMIN'/);

assert.match(migration, /create table private\.ctg_superadmin_owner/i);
assert.match(migration, /enable row level security/i);
assert.match(migration, /revoke all on table private\.ctg_superadmin_owner from public, anon, authenticated, service_role/i);
assert.match(migration, /create unique index ctg_only_one_superadmin_idx[\s\S]*where investment_role = 'SUPER_ADMIN'/i);
assert.match(migration, /before insert or update of user_id, investment_role/i);
assert.match(migration, /o\.user_id = new\.user_id/);
assert.match(migration, /CTG_SUPERADMIN_OWNER_ONLY/);
assert.match(migration, /CTG_SUPERADMIN_OWNER_IMMUTABLE/);
assert.match(migration, /get_investment_role\(\) is distinct from 'SUPER_ADMIN'/);
assert.match(migration, /revoke all on function public\.set_investment_user_role\(uuid,text\) from public, anon, authenticated, service_role/i);
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d{4})'/.exec(version)?.[1]) >= 161);
// El Command Center debe dar acceso visible a todas las secciones (agrupadas, sin líneas de texto sueltas).
const sections = await read('src/lib/admin/sections.ts');
const overview = await read('src/app/admin/page.tsx');
for (const href of ['/admin/transparencia', '/admin/referidos', '/admin/misiones', '/admin/pqr', '/admin/aprobaciones', '/admin/release-readiness', '/admin/finance/wallet-health']) {
  assert.ok(sections.includes(`href: '${href}'`), `${href} debe estar en el mapa de secciones del panel.`);
}
for (const href of ['/admin/transparencia', '/admin/referidos', '/admin/misiones']) {
  assert.match(sections, new RegExp(`href: '${href}', label: '[^']+', roles: \\['SUPER_ADMIN'\\]`), `${href} sigue siendo solo SUPER_ADMIN.`);
}
assert.match(overview, /visibleGroups\(investmentRole\)/, 'El Command Center debe renderizar las secciones filtradas por rol.');
assert.doesNotMatch(overview, /font-semibold text-\[#e3b653\]/, 'No deben quedar enlaces sueltos de texto dorado.');
console.log('Superadmin owner and dual dashboard invariants: PASS');

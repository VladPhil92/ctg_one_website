import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [rolesApi, policy, personalPage, personalUi, adminNav, middleware, rolesLayout, rolesUi, migration, version] = await Promise.all([
  read('src/app/api/admin/roles/route.ts'),
  read('src/lib/auth/dashboard-access.ts'),
  read('src/app/dashboard/page.tsx'),
  read('src/components/dashboard/InvestorDashboard.tsx'),
  read('src/components/admin/AdminNav.tsx'),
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

// The roles console must not call service-only RPCs from the browser (EXECUTE was
// revoked for authenticated in migrations 0114/0144). Reads go through a
// SUPER_ADMIN-authorized server route; writes go through the step-up/MFA gated
// financial-control boundary.
assert.doesNotMatch(rolesUi, /supabase\.rpc|@\/lib\/supabase\/client/, 'Roles UI must not use the browser Supabase client.');
assert.doesNotMatch(rolesUi, /set_investment_user_role|list_investment_role_assignments/, 'Roles UI must not call legacy RPCs.');
assert.match(rolesUi, /fetch\('\/api\/admin\/roles'/);
assert.match(rolesUi, /runFinancialControl\(\{operation:'role\.set'/);
assert.match(rolesApi, /auth\.getUser\(\)/);
assert.match(rolesApi, /profile\.data\?\.role !== 'admin' \|\| investment\.data\?\.investment_role !== 'SUPER_ADMIN'/);
assert.match(rolesApi, /noStoreJson\(\{ error: 'No autorizado' \}, 403\)/);
assert.match(rolesApi, /createAdminClient\(\)/);
assert.match(rolesApi, /\.limit\(ROSTER_LIMIT\)/, 'Role roster read must be bounded.');
assert.ok(rolesApi.indexOf("investment.data?.investment_role !== 'SUPER_ADMIN'") < rolesApi.indexOf('createAdminClient()'), 'Authorize before using the service-role client.');
assert.doesNotMatch(rolesApi, /export async function (POST|PUT|PATCH|DELETE)/, 'Roster route is read-only.');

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
console.log('Superadmin owner and dual dashboard invariants: PASS');

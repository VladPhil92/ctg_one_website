import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [migration, health, infra, route, version] = await Promise.all([
  read('supabase/migrations/20261217223000_0162_system_health_server_boundary.sql'),
  read('src/lib/observability/health.ts'),
  read('src/lib/observability/infrastructure-health.ts'),
  read('src/app/api/admin/system-health/route.ts'),
  read('src/lib/observability/schema-version.ts'),
]);

// Database boundary: server-only wrapper that revalidates the actor as SUPER_ADMIN.
assert.match(migration, /function public\.get_system_migration_health_server\(p_actor_user_id uuid\)/);
assert.match(migration, /security definer\s+set search_path = ''/i);
assert.match(migration, /_assert_investment_server_actor\(p_actor_user_id, null, false, true\)/);
assert.match(migration, /revoke all on function public\.get_system_migration_health_server\(uuid\)\s+from public, anon, authenticated, service_role/i);
assert.match(migration, /grant execute on function public\.get_system_migration_health_server\(uuid\) to service_role/i);
assert.doesNotMatch(migration, /grant execute[^;]*(authenticated|anon)/i);
assert.doesNotMatch(migration, /\b(insert|update|delete)\b\s/i, 'Migration observability wrapper must be read-only.');

// Runtime: legacy service-only RPCs are never called with the operator session.
assert.doesNotMatch(health, /\bsupabase\.rpc\('(get_system_migration_health|list_investment_role_assignments)'/);
assert.match(health, /privileged\.rpc\('get_system_migration_health_server', \{ p_actor_user_id: userId \}\)/);
assert.doesNotMatch(infra, /rpc\('get_system_migration_health'\)/);
assert.match(infra, /probeRuntimeSchemaCompatibility\(\)/, 'Schema drift must use the canonical server-side probe.');
assert.match(infra, /EXPECTED_DATABASE_MIGRATION/);

// Route: SUPER_ADMIN authorization must precede service-role usage.
const authz = route.indexOf("investmentProfile?.investment_role !== 'SUPER_ADMIN'");
const adminUse = route.indexOf('createAdminClient()');
assert.ok(authz > 0 && adminUse > authz, 'Authorize SUPER_ADMIN before creating the service-role client.');
assert.match(route, /collectSystemHealth\(supabase, user\.id, createAdminClient\(\)\)/);

assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d{4})'/.exec(version)?.[1]) >= 162);
console.log('System Health server boundary invariants: PASS');

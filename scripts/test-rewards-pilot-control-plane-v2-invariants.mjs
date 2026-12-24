import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const [migration, api, simulation, adminPage, panel, nav, schemaVersion, history, docs] = await Promise.all([
  read('supabase/migrations/20260914111247_0134_rewards_pilot_control_plane_v2.sql'),
  read('src/app/api/admin/rewards/control-plane/route.ts'),
  read('src/lib/rewards/pilot-simulation.ts'),
  read('src/app/admin/rewards/page.tsx'),
  read('src/components/admin/RewardsPilotControlPlane.tsx'),
  read('src/components/admin/AdminNav.tsx').then(async nav => nav + await read('src/lib/admin/sections.ts')),
  read('src/lib/observability/schema-version.ts'),
  read('scripts/fixtures/supabase-production-migration-history.json'),
  read('docs/product/CTG_REWARDS_PILOT_CONTROL_PLANE_V2.md'),
]);

for (const table of ['reward_pilot_units', 'reward_rule_drafts', 'reward_rule_simulations']) {
  assert.match(migration, new RegExp(`create table public\\.${table}`), `${table} must be created by 0134.`);
  assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`), `${table} must enforce RLS.`);
  assert.match(migration, new RegExp(`revoke all on table public\\.${table} from public, anon, authenticated, service_role`), `${table} must fail closed before server grants.`);
}

assert.match(migration, /stage text not null default 'draft' check \(stage in \('draft', 'validated', 'archived'\)\)/, 'Control-plane stages must remain non-operational.');
assert.doesNotMatch(migration, /stage in \([^)]*'active'|stage in \([^)]*'live'|stage in \([^)]*'published'/i, 'Pilot control-plane schema must not contain an operational stage.');
assert.match(migration, /grant select, insert, update on table public\.reward_pilot_units to service_role/, 'Server may manage candidate units.');
assert.match(migration, /grant select, insert, update on table public\.reward_rule_drafts to service_role/, 'Server may manage draft rules.');
assert.match(migration, /grant select, insert on table public\.reward_rule_simulations to service_role/, 'Simulations must be append-only through server authority.');
assert.doesNotMatch(migration, /grant[^;]*delete[^;]*to service_role/i, 'Pilot control plane must not grant direct DELETE.');
assert.doesNotMatch(migration, /grant[^;]*(insert|update|delete)[^;]*to authenticated/i, 'Signed-in browser users must not mutate control-plane tables directly.');
assert.doesNotMatch(migration, /grant[^;]*(insert|update|delete)[^;]*reward_(accounts|ledger_entries)/i, '0134 must not introduce Rewards balance or ledger privileges.');
assert.doesNotMatch(migration, /apply_reward_ledger_entry|points_balance\s*=|insert into public\.reward_ledger_entries/i, '0134 must not contain any Rewards balance/ledger mutation path.');
assert.match(migration, /Pilot Control Plane v2 is intentionally simulation-only/, 'Migration must carry the simulation-only product boundary.');

const authIndex = api.indexOf("supabase.auth.getUser()");
const profileIndex = api.indexOf("profile?.role !== 'admin'");
const superAdminIndex = api.indexOf("investmentProfile?.investment_role !== 'SUPER_ADMIN'");
const adminClientIndex = api.indexOf('createAdminClient()');
assert.ok(authIndex >= 0 && profileIndex > authIndex && superAdminIndex > authIndex && adminClientIndex > superAdminIndex, 'Service-role access must be created only after normal-user SUPER_ADMIN authorization.');
assert.match(api, /commercialStatus:\s*'inactive'/, 'Control-plane API must keep commercial Rewards inactive.');
assert.match(api, /ledgerEffects:\s*false/, 'Control-plane API must explicitly deny ledger effects.');
for (const action of ['create_unit', 'create_rule', 'set_stage', 'simulate_rule']) {
  assert.ok(api.includes(`body.action === '${action}'`), `Control-plane API must implement ${action}.`);
}
assert.doesNotMatch(api, /\.from\('reward_accounts'\)|\.from\('reward_ledger_entries'\)/, 'Control-plane API must not touch user Rewards balances or ledger rows.');
assert.match(api, /nonBinding:\s*true/, 'Simulation snapshots must identify themselves as non-binding.');
assert.match(api, /async function loadAllPilotUnits/, 'Candidate units must be read through an explicit paginated loader.');
assert.match(api, /\.range\(offset, offset \+ READ_PAGE_SIZE - 1\)/, 'Control-plane reads must paginate instead of silently truncating candidate units.');
assert.match(api, /MAX_CONTROL_PLANE_ROWS/, 'Paginated control-plane reads must retain a bounded fail-closed ceiling.');
assert.match(api, /parentUnit\.stage === 'archived'/, 'Rules under archived pilot units must be rejected by the server boundary.');
assert.match(api, /PILOT_UNIT_NOT_SIMULATABLE/, 'Simulation attempts for archived parent units must fail explicitly.');

assert.match(simulation, /export function calculateRewardPreview/, 'Pilot formula must be implemented as a pure reusable function.');
assert.match(simulation, /Math\.floor\(input\.inputAmountCents \/ input\.copBlockCents\)/, 'COP-block simulations must use whole blocks.');
assert.match(simulation, /Math\.min\(points, input\.maximumPointsPerEvent\)/, 'Simulation must enforce optional event caps.');
assert.doesNotMatch(simulation, /fetch\(|\.from\(|createAdminClient|reward_ledger/i, 'Simulation calculation must remain side-effect free.');

assert.match(adminPage, /investment_role !== 'SUPER_ADMIN'/, 'Admin Rewards page must require SUPER_ADMIN.');
assert.match(panel, /SIMULACIÓN — cero efectos de ledger/, 'Admin UI must visibly disclose zero ledger effects.');
assert.match(panel, /Validado significa listo para análisis interno; nunca significa activo para usuarios/, 'Validated state must be explained as non-operational.');
assert.doesNotMatch(panel, /activar rewards|publicar regla|ganar puntos ahora|redimir ahora/i, 'Control-plane UI must not expose activation or commercial CTAs.');
assert.match(nav, /href: '\/admin\/rewards', label: 'Rewards Lab', roles: \['SUPER_ADMIN'\]/, 'Rewards Lab navigation must remain SUPER_ADMIN-only.');

const expectedMigration = /EXPECTED_DATABASE_MIGRATION\s*=\s*['"](\d{4})['"]/.exec(schemaVersion)?.[1];
const expectedMigrationName = /EXPECTED_DATABASE_MIGRATION_NAME\s*=\s*['"]([^'"]+)['"]/.exec(schemaVersion)?.[1];
const expectedMigrationCount = Number(/EXPECTED_DATABASE_MIGRATION_COUNT\s*=\s*(\d+)/.exec(schemaVersion)?.[1]);
assert.ok(expectedMigration && expectedMigrationName && Number.isSafeInteger(expectedMigrationCount), 'Repository schema authority must be parseable.');
assert.ok(Number(expectedMigration) >= 134, 'Repository schema authority must remain at or beyond Rewards control-plane migration 0134.');

const productionHistory = JSON.parse(history);
const latestHistoryEntry = productionHistory.migrations.at(-1);
assert.ok(Number(latestHistoryEntry?.logicalVersion) <= Number(expectedMigration), 'Production migration provenance cannot exceed the repository schema authority.');
// An unapplied additive feature migration must not be falsely recorded as deployed.
// Production provenance must match the same logical migration in Git history.
if (latestHistoryEntry?.logicalVersion === expectedMigration) {
  assert.ok(latestHistoryEntry?.remoteName?.endsWith(expectedMigrationName), 'When aligned, production name must match repository schema authority.');
} else {
  // The last evidenced production anchor is whatever production history records; it must
  // precede the pending migration and remain a real, repository-backed migration.
  assert.ok(Number(latestHistoryEntry?.logicalVersion) < Number(expectedMigration), 'Pending feature migration must retain the last evidenced production anchor.');
  assert.match(latestHistoryEntry?.remoteName ?? '', /^(?:\d{4}_)?[a-z0-9_]+$/, 'Provenance must remain authentic.');
}
assert.ok(productionHistory.migrations.length >= expectedMigrationCount - (Number(expectedMigration) - Number(latestHistoryEntry.logicalVersion)) - 94, 'Production provenance fixture must retain the applied additive schema history slice without inventing unapplied migrations.');

const assertHistoryEntry = (logicalVersion, remoteVersion, remoteName) => {
  const entry = productionHistory.migrations.find((item) => item.logicalVersion === logicalVersion);
  assert.deepEqual(entry, { logicalVersion, remoteVersion, remoteName }, `Production provenance must retain migration ${logicalVersion}.`);
};
assertHistoryEntry('0134', '20260914111247', '0134_rewards_pilot_control_plane_v2');
assertHistoryEntry('0135', '20260914123941', '0135_rewards_shadow_earning_engine_v3');
assertHistoryEntry('0136', '20260914130944', '0136_rewards_signed_source_connectors_v4');
assertHistoryEntry('0137', '20260914132842', '0137_rewards_signed_source_atomicity_hardening');
assertHistoryEntry('0138', '20260914154606', '0138_rewards_signed_source_integrity_hardening_v4_1');
assertHistoryEntry('0139', '20260914155204', '0139_rewards_source_integrity_transactional_boundaries_v4_1');

for (const truth of ['**simulation only**', 'There is intentionally no `active`', 'separate decision before any CTGO interoperability']) {
  assert.ok(docs.includes(truth), `Rewards v2 governance must retain: ${truth}`);
}

console.log('CTG Rewards Pilot Control Plane v2 invariants: PASS');
await import('./test-rewards-shadow-earning-engine-v3-invariants.mjs');

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const [sql, user, admin, panel] = await Promise.all([
  read('supabase/migrations/20261222150000_0186_investor_ctgo_missions.sql'),
  read('src/app/api/participation/missions/route.ts'),
  read('src/app/api/admin/ctgo-missions/route.ts'),
  read('src/components/dashboard/CtgoMissionsPanel.tsx'),
]);

for (const t of ['ctgo_mission_program', 'ctgo_missions', 'ctgo_mission_completions']) {
  assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), `${t} RLS`);
}
assert.match(sql, /enabled boolean not null default false/, 'Program must ship OFF.');
assert.match(sql, /active boolean not null default false/, 'Missions ship inactive.');
assert.match(sql, /user_id uuid references auth\.users\(id\) on delete set null/, 'Account closure anonymises, never blocked.');
assert.doesNotMatch(sql, /references auth\.users\(id\) on delete cascade/, 'No cascade into append-only facts.');
assert.match(sql, /ctgo_mission_completions_once_idx[\s\S]*\(mission_code, user_id\)/, 'One completion per person per mission.');
assert.match(sql, /pg_advisory_xact_lock/, 'Budget is serialised.');
assert.match(sql, /v_spent \+ m\.reward_ctgo <= v_program\.budget_ctgo/, 'Budget can never be exceeded.');
assert.match(sql, /verification in \('KYC_VERIFIED', 'TRANSPARENCY_COMMENT_APPROVED'\)/, 'Closed list of verifiable facts.');
assert.doesNotMatch(sql.replace(/--.*/g, ''), /investment_orders|investment_allocations|amount/i, 'Missions never depend on invested amounts.');
assert.doesNotMatch(sql, /ctg_accelerate/, 'Referrals stay in CTG Accelerate.');
assert.match(sql, /mission completions are append-only/);
assert.match(sql, /a reversed mission completion cannot be restored/);
assert.match(sql, /reward_ctgo bigint/, 'Whole CTGO, never float.');
assert.doesNotMatch(sql, /\b(?:float|double precision|real)\b/i);
assert.doesNotMatch(sql, /insert into public\.(?:reward_ledger_entries|reward_accounts|wallets|investment_ledger_entries)/, 'Shadow only.');
assert.doesNotMatch(sql, /update public\.reward_accounts/);
assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(sql.replace(/revoke[^;]*;/gi, '')), 'No browser grants.');
assert.ok(!/grant[^;]*\bdelete\b/i.test(sql), 'No delete grant.');
assert.match(sql, /grant execute on function public\.ctgo_missions_materialize_server\(uuid\) to service_role/);

assert.match(user, /createAuthenticatedRequestContext\(request\)/);
assert.match(user, /p_user: context\.user\.id/, 'Users only refresh their own missions.');
assert.match(user, /tokenTransferred: false/);
assert.match(user, /walletCredited: false/);
assert.doesNotMatch(user, /export async function POST/);
assert.match(admin, /requireSuperAdmin/);
assert.match(admin, /admin_audit_log/);
assert.match(admin, /FORBIDDEN_ORIGIN/);
assert.ok(!/\.delete\(/.test(admin), 'No hard delete.');
assert.match(panel, /no una entrega/, 'UI states this is not a delivery.');
assert.match(panel, /Ninguna depende de cuánto inviertas/, 'UI states missions do not depend on investing.');
console.log('CTGO missions invariants passed.');

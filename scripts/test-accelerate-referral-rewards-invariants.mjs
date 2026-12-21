import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const [sql, user, admin, panel] = await Promise.all([
  read('supabase/migrations/20261221230000_0183_accelerate_referral_rewards.sql'),
  read('src/app/api/accelerate/rewards/route.ts'),
  read('src/app/api/admin/accelerate-rewards/route.ts'),
  read('src/components/dashboard/ReferralRewardsPanel.tsx'),
]);

for (const t of ['ctg_accelerate_reward_policy', 'ctg_accelerate_reward_events']) {
  assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), `${t} RLS`);
}
assert.match(sql, /enabled boolean not null default false/, 'Program must ship OFF.');
assert.match(sql, /referred_user_id uuid unique references auth\.users\(id\) on delete set null/, 'One reward per referred person, ever; account closure anonymises instead of deleting.');
assert.match(sql, /referrer_user_id uuid references auth\.users\(id\) on delete set null/, 'Account closure must not be blocked by the append-only guard.');
assert.doesNotMatch(sql, /references auth\.users\(id\) on delete cascade/, 'No cascade into append-only facts.');
assert.match(user, /limit\(1001\)/, 'Totals are independent of the history display limit.');
assert.match(sql, /referrer_user_id <> referred_user_id/, 'No self rewards.');
assert.match(sql, /ipp\.kyc_status = 'VERIFIED'/);
assert.match(sql, /io\.status = 'ALLOCATED'/);
assert.match(sql, /pg_advisory_xact_lock/, 'Materialisation is serialised per referrer.');
assert.match(sql, /referral reward events are append-only/, 'No hard delete.');
assert.match(sql, /a reversed referral reward cannot be restored/);
assert.doesNotMatch(sql, /insert into public\.(?:reward_ledger_entries|reward_accounts|wallets|investment_ledger_entries)/, 'Shadow only: never credits a ledger.');
assert.doesNotMatch(sql, /update public\.reward_accounts/, 'Shadow only: never touches balances.');
assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(sql.replace(/revoke[^;]*;/gi, '')), 'No browser grants.');
assert.ok(!/grant[^;]*\bdelete\b/i.test(sql), 'No delete grant.');
assert.match(sql, /grant execute on function public\.ctg_accelerate_materialize_rewards_server\(uuid\) to service_role/);

assert.match(user, /createAuthenticatedRequestContext\(request\)/);
assert.match(user, /p_referrer: context\.user\.id/, 'Users only refresh their own rewards.');
assert.match(user, /cashBalanceCredits: false/);
assert.match(user, /principalRecoveryCredits: false/);
assert.doesNotMatch(user, /export async function POST/);
assert.ok(!/referred_user_id/.test(user), 'Referred identities are never returned.');
assert.match(admin, /requireSuperAdmin/);
assert.match(admin, /admin_audit_log/);
assert.match(admin, /FORBIDDEN_ORIGIN/);
assert.ok(!/\.delete\(/.test(admin), 'No hard delete.');
assert.match(panel, /no es dinero ni CTGO/, 'UI must state credit is not money or CTGO.');
assert.match(panel, /Nunca cambia por sí solo el plazo/, 'UI must state maturity is unchanged.');
assert.match(sql, /credit_cents bigint not null/, 'Integer cents, never float.');
assert.doesNotMatch(sql, /update public\.(?:pisao_loans|pisao_loan_installments|investment_orders)/, 'Never applies credit to a contract.');
assert.match(user, /contractMaturityChanges: false/);
console.log('Accelerate referral rewards invariants passed.');

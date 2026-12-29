import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const dir = new URL('../supabase/migrations/', import.meta.url);
const file = (await readdir(dir)).find(f => f.includes('_0202_withdrawal_policy_gate'));
assert.ok(file, 'migration 0202 exists');
const sql = await readFile(new URL(file, dir), 'utf8');

// Off by default; no invented business figures.
assert.match(sql, /enforced boolean not null default false/, 'policy is off by default');
assert.match(sql, /constraint withdrawal_policy_figures_required check \(\s*not enforced or/, 'cannot enforce with undefined figures');
for (const col of ['min_amount_cents', 'max_per_request_cents', 'max_per_24h_cents', 'max_per_30d_cents', 'destination_cooldown_hours', 'request_expiry_days']) {
  assert.match(sql, new RegExp(`${col} (bigint|integer) check \\(${col} is null or`), `${col} has no default value`);
}
assert.ok(!/insert into public\.investment_withdrawal_policy[^;]*(cents|hours|days)/i.test(sql), 'no figure is seeded');

// Server-only boundary.
assert.match(sql, /revoke all on table public\.investment_withdrawal_policy from public, anon, authenticated/);
for (const fn of ['expire_stale_withdrawals_server()', 'set_withdrawal_policy_server(uuid,jsonb,text)', 'verify_payout_destination_server(uuid,uuid,text)']) {
  const name = fn.split('(')[0];
  assert.match(sql, new RegExp(`revoke all on function public\\.${name}\\([^)]*\\) from public, anon, authenticated`), `${name} revoked from browsers`);
  assert.match(sql, new RegExp(`grant execute on function public\\.${name}\\([^)]*\\) to service_role`), `${name} service_role only`);
}

// Policy checks live inside request_withdrawal under the spend lock.
const req = sql.slice(sql.indexOf('create or replace function public.request_withdrawal'));
assert.ok(req.indexOf('pg_advisory_xact_lock') < req.indexOf('v_policy.enforced'), 'limits evaluated after the per-user lock');
for (const msg of ['identity verification required', 'payout destination not verified', 'waiting period', 'below the minimum', 'per-request', '24-hour', '30-day']) {
  assert.ok(req.includes(msg), `request_withdrawal enforces: ${msg}`);
}

// Cancel is limited to the owner and to REQUESTED; nothing is deleted.
const cancel = sql.slice(sql.indexOf('function public.cancel_withdrawal'), sql.indexOf('create or replace function public.expire_stale_withdrawals_server'));
assert.match(cancel, /participant_user_id <> auth\.uid\(\)/);
assert.match(cancel, /status <> 'REQUESTED'/);
assert.ok(!/delete from/i.test(sql), 'no hard delete of financial facts');

// Destination verification is bound to the exact fingerprint and cannot be self-granted.
assert.match(sql, /cannot verify own destination/);
assert.match(sql, /payout_destination_verified_fingerprint is distinct from v_fingerprint/);

// Schema expectation follows the migration.
const schema = await readFile(new URL('../src/lib/observability/schema-version.ts', import.meta.url), 'utf8');
assert.match(schema, /EXPECTED_DATABASE_MIGRATION = '(\d{4})'/);
assert.ok(Number(schema.match(/EXPECTED_DATABASE_MIGRATION = '(\d{4})'/)[1]) >= 202, 'expected schema is at least 0202');

console.log('withdrawal policy invariants: ok');

// Admin surface (fase 2B): SUPER_ADMIN + MFA, server-only RPCs, reason required, wired into nav and middleware.
const [route, page, nav, middleware] = await Promise.all([
  readFile(new URL('../src/app/api/admin/withdrawal-policy/route.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/app/admin/finance/withdrawal-policy/page.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/lib/admin/sections.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/lib/supabase/middleware.ts', import.meta.url), 'utf8'),
]);
assert.match(route, /SUPER_ADMIN/);
assert.match(route, /sessionHasMfa/, 'route requires MFA');
assert.match(route, /set_withdrawal_policy_server/);
assert.match(route, /verify_payout_destination_server/);
assert.match(route, /REASON_MIN = 10/, 'reason is mandatory');
assert.match(route, /Cache-Control', 'private, no-store'/);
assert.ok(!/NEXT_PUBLIC/.test(route), 'no public env in server route');
assert.match(page, /\/api\/admin\/withdrawal-policy/, 'page uses the API route');
assert.ok(!/createAdminClient|SERVICE_ROLE/.test(page), 'no service role in browser code');
assert.match(nav, /'\/admin\/finance\/withdrawal-policy'/, 'nav entry');
assert.match(middleware, /prefix:'\/admin\/finance\/withdrawal-policy', roles:\['SUPER_ADMIN'\]/, 'middleware gate');

// Saldo CTG withdrawals (migration 0207): server-only, off by default, money only through holds and the ledger.
const wfile = (await readdir(dir)).find(f => f.includes('_0207_wallet_withdrawals'));
assert.ok(wfile, 'migration 0207 exists');
const wsql = await readFile(new URL(wfile, dir), 'utf8');
assert.match(wsql, /enabled boolean not null default false/, 'wallet withdrawals are off by default');
assert.ok(!/update public\.wallet_withdrawal_gate\s+set enabled = true/i.test(wsql.replace(/create function public\.set_wallet_withdrawal_gate_server[\s\S]*?end \$\$;/, '')), 'migration never turns the gate on');
assert.ok(!/grant execute on function[^;]*to (anon|authenticated)/i.test(wsql), 'no browser role may execute withdrawal functions');
assert.match(wsql, /reserve_wallet_funds_server\(p_user_id, 'cop_transfer'/, 'funds are reserved through the hold registry');
assert.match(wsql, /transition_wallet_fund_hold_server\([^)]*'capture', 'bank', 'cop_withdrawal'/, 'debit only on captured bank evidence');
assert.match(wsql, /WITHDRAWAL_POLICY_NOT_ENFORCED/, 'requires the shared policy');
assert.match(wsql, /WITHDRAWAL_SEPARATE_PAYER_REQUIRED/);
assert.ok(!/delete from public\.wallet_/i.test(wsql), 'no hard delete of withdrawal facts');
assert.ok(!/update public\.wallets\b/i.test(wsql), 'wallet cache is touched only by the ledger/hold functions');
const ci = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
assert.match(ci, /scripts\/wallet-withdrawals-db-test\.sql/, 'CI runs the database proof');

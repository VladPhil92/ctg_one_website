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

// Saldo CTG withdrawals, application layer (phase 2D): server boundaries, no service role or raw errors in the browser.
const userRoute = await readFile(new URL('../src/app/api/wallet/withdrawals/route.ts', import.meta.url), 'utf8');
const opRoute = await readFile(new URL('../src/app/api/admin/wallet/withdrawals/route.ts', import.meta.url), 'utf8');
const opPage = await readFile(new URL('../src/app/admin/finance/wallet-withdrawals/page.tsx', import.meta.url), 'utf8');
const panel = await readFile(new URL('../src/components/dashboard/WalletWithdrawalPanel.tsx', import.meta.url), 'utf8');
const sweep = await readFile(new URL('../scripts/send-interest-emails.mjs', import.meta.url), 'utf8');
// The holder always comes from the session, never from the request body.
assert.match(userRoute, /p_user_id: userId/);
assert.ok(!/body\.userId|input\.userId|p_user_id: body/.test(userRoute), 'holder is never taken from the body');
for (const fn of ['request_wallet_withdrawal_server', 'cancel_wallet_withdrawal_server', 'set_wallet_payout_destination_server']) assert.match(userRoute, new RegExp(fn));
assert.match(userRoute, /Cache-Control', 'private, no-store'/);
assert.ok(!/error\.message[^;]*\}\s*,\s*\{?\s*status/.test(userRoute) && !/json\(\{ error: (result|error)\.error\.message/.test(userRoute), 'raw database messages never reach the browser');
assert.ok(!/^export (async )?function (?!GET|POST)/m.test(userRoute + opRoute), 'route files export only HTTP handlers');
// Operators: role + MFA, actor from the session, money moves only with a reference.
assert.match(opRoute, /sessionHasMfa/);
assert.match(opRoute, /p_actor_id: ctx\.userId/);
assert.ok(!/actorId|body\.actor/.test(opRoute), 'operator identity is never taken from the body');
assert.match(opRoute, /if \(ctx\.role !== 'SUPER_ADMIN'\) return json\(\{ error: 'FORBIDDEN' \}, 403\)/, 'only SUPER_ADMIN changes the gate');
assert.match(opRoute, /confirm_wallet_withdrawal_server/);
assert.match(opRoute, /reference: z\.string\(\)\.trim\(\)\.min\(1\)/, 'a bank reference is mandatory to confirm');
// Browser code: no service role, no direct table access for the money path.
for (const [name, text] of [['operator page', opPage], ['user panel', panel]]) {
  assert.ok(!/createAdminClient|SERVICE_ROLE|createClient\(/.test(text), `${name} has no direct database client`);
}
assert.match(opPage, /\/api\/admin\/wallet\/withdrawals/);
assert.match(panel, /\/api\/wallet\/withdrawals/);
assert.match(panel, /requestKey/, 'idempotency key on every request');
assert.match(nav, /'\/admin\/finance\/wallet-withdrawals'/, 'nav entry for the wallet queue');
assert.match(middleware, /prefix:'\/admin\/finance\/wallet-withdrawals', roles:\['SUPER_ADMIN','FINANCE_ADMIN'\]/, 'middleware gate for the wallet queue');
assert.match(sweep, /sweepExpiredWithdrawals/, 'expiry sweep runs in the scheduled worker');

// Review hardening (migration 0208): verification bound to the reviewed destination, readable status, SQL-side queues.
const hfile = (await readdir(dir)).find(f => f.includes('_0208_withdrawal_review_hardening'));
assert.ok(hfile, 'migration 0208 exists');
const hsql = await readFile(new URL(hfile, dir), 'utf8');
assert.match(hsql, /WITHDRAWAL_DESTINATION_CHANGED/, 'wallet verification refuses a changed destination');
assert.match(hsql, /payout destination changed/, 'investment verification refuses a changed destination');
assert.match(hsql, /revoke all on function public\.verify_wallet_payout_destination_server\(uuid, uuid, text\) from public, anon, authenticated, service_role/, 'unbound wallet verification is closed');
assert.match(hsql, /revoke all on function public\.verify_payout_destination_server\(uuid, uuid, text\) from public, anon, authenticated, service_role/, 'unbound investment verification is closed');
assert.ok(!/grant execute on function[^;]*to (anon|authenticated)/i.test(hsql), '0208 grants nothing to browser roles');
assert.ok(!/create table|alter table|insert into public\.(wallet|investment)_/i.test(hsql.replace(/insert into public\.investment_audit_log[\s\S]*?;/g, '')), '0208 changes no tables or data');
assert.match(opRoute, /verify_reviewed_wallet_payout_destination_server/);
assert.match(opRoute, /list_pending_wallet_payout_destinations_server/);
assert.ok(!/from\('wallet_fund_hold_gate_v2'\)/.test(userRoute + opRoute), 'the hold gate is read through the server function, not the table');
assert.match(route, /verify_reviewed_payout_destination_server/);
assert.match(route, /list_pending_payout_destinations_server/);
assert.ok(!/rpc\('verify_payout_destination_server'/.test(route), 'investment route uses the reviewed function');

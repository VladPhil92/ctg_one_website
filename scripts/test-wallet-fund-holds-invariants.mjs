// Static invariants for migration 0188 (wallet fund holds). Real-database behavior is proven in CI by
// scripts/financial-fund-holds-db-test.sql and scripts/financial-fund-holds-concurrency-test.sh.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
const file = readdirSync(dir).find((f) => f.endsWith('_0188_wallet_fund_holds_registry.sql'));
assert.ok(file, 'migration 0188 must exist');
const sql = readFileSync(dir + file, 'utf8');

assert.match(sql, /wallet_fund_hold_gate_v2[\s\S]*enabled boolean not null default false/, 'kill switch defaults off');
assert.doesNotMatch(sql, /update\s+public\.wallet_fund_hold_gate_v2/i, 'migration must never enable the gate');
assert.match(sql, /raise exception 'HOLD_DISABLED'/);
for (const t of ['wallet_fund_holds_v2', 'wallet_fund_hold_events_v2', 'wallet_fund_hold_gate_v2']) {
  assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), `${t} RLS`);
}
assert.doesNotMatch(sql, /grant\s+[^;]*\b(insert|update|delete|all)\b[^;]*\bto\s+[^;]*\b(anon|authenticated|service_role)\b/i, 'no write grants to API roles');
assert.doesNotMatch(sql, /grant execute[^;]*to\s+(anon|authenticated)\b/i, 'RPCs are service_role only');
assert.match(sql, /grant execute on function public\.reserve_wallet_funds_server[^;]*to service_role/);
assert.match(sql, /grant execute on function public\.transition_wallet_fund_hold_server[^;]*to service_role/);
// Wallet row lock precedes the replay lookup (same serialization point as consume_wallet_cop_balance_server).
for (const fn of ['reserve_wallet_funds_server', 'transition_wallet_fund_hold_server']) {
  const body = sql.slice(sql.indexOf(`create function public.${fn}`));
  assert.ok(body.indexOf('from public.wallets') < body.indexOf('from public.wallet_fund_hold'), `${fn}: lock before replay`);
  assert.match(body.slice(0, 1200), /security definer set search_path = ''/);
}
assert.match(sql, /_wallet_ledger_assert_balanced/);
assert.match(sql, /COP_FUND_HOLD_CLEARING/);
assert.doesNotMatch(sql, /COP_EXTERNAL_CLEARING/, 'never reuse external clearing for unverified settlement');
assert.doesNotMatch(sql, /\b(float|double precision|numeric|real)\b/i, 'integer cents only');
assert.doesNotMatch(sql, /drop\s+(table|function)|alter\s+table\s+public\.wallets\b/i, 'additive only');
console.log('wallet fund holds invariants passed');

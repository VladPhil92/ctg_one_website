// Only for the clean, disposable Supabase CI database AFTER baseline recovery.
// Never connect to a configurable URL; never run as an application runtime.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

assert.equal(process.env.CI, 'true', 'This is a destructive fixture test, CI only');
assert.equal(process.env.CTG_FINANCIAL_TEST_TARGET, 'local-ephemeral-supabase');
const url = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const args = [url, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1'];
const query = sql => {
  const r = spawnSync('psql', [...args, '-c', sql], { encoding: 'utf8', timeout: 15000 });
  assert.equal(r.status, 0, r.error?.message ?? r.stderr);
  return r.stdout.trim();
};
assert.equal(query("select count(*) from auth.users"), '0', 'CI fixture requires a clean auth database');
assert.equal(query("select current_database()"), 'postgres');
const setup = spawnSync('psql', [...args, '-f',
  fileURLToPath(new URL('./financial-ledger-concurrency-fixture.sql', import.meta.url))],
  { encoding: 'utf8', timeout: 20000 });
assert.equal(setup.status, 0, setup.error?.message ?? setup.stderr);

const user = '22000000-0000-0000-0000-000000000001';
const debit = (key, ref, cents) =>
  "select public.consume_wallet_cop_balance_server('" + user + "'," + cents + ",'" + key + "','" + ref + "','Phase 02A CI fixture')";
const clients = [];
function client(app, sql) {
  const p = spawn('psql', args, {
    env: { ...process.env, PGAPPNAME: app, PGOPTIONS: '-c statement_timeout=20000 -c idle_in_transaction_session_timeout=20000' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  clients.push(p);
  const state = { stdout: '', stderr: '', result: null };
  p.stdout.setEncoding('utf8').on('data', x => { state.stdout += x; });
  p.stderr.setEncoding('utf8').on('data', x => { state.stderr += x; });
  p.on('error', e => { state.result = { code: null, error: e.message }; });
  p.on('close', (code, signal) => { state.result = { code, signal }; });
  p.stdin.on('error', e => { state.stderr += e.message; });
  p.stdin.write(sql + '\n');
  return { p, state };
}
async function until(predicate, label, timeout = 12000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await sleep(75);
  }
  throw new Error('Timed out: ' + label);
}
const keyA = 'phase02-concurrent-a';
const keyB = 'phase02-concurrent-b';
try {
  const a = client('ctg-phase02-a', 'BEGIN; SET LOCAL ROLE service_role; ' +
    debit(keyA, 'PHASE02-A', 6000) + "; SELECT 'FIRST_DEBIT_HELD';");
  await until(() => a.state.stdout.includes('FIRST_DEBIT_HELD') || a.state.result, 'first transaction holding lock');
  assert.ok(a.state.stdout.includes('FIRST_DEBIT_HELD'), a.state.stderr);
  const b = client('ctg-phase02-b', 'SET ROLE service_role; ' + debit(keyB, 'PHASE02-B', 6000) + ';');
  b.p.stdin.end();
  await until(() => b.state.result || query(
    "select exists(select 1 from pg_stat_activity where application_name='ctg-phase02-b' and wait_event_type='Lock')") === 't',
    'second transaction blocked on a real PostgreSQL lock');
  assert.equal(b.state.result, null, 'second debit must wait for the first transaction lock');
  a.p.stdin.end('COMMIT;\n');
  await until(() => a.state.result && b.state.result, 'settlement of both transactions');
  assert.equal(a.state.result.code, 0, a.state.stderr);
  assert.notEqual(b.state.result.code, 0, 'competing overdraft must fail');
  assert.match(b.state.stderr, /WALLET_COP_INSUFFICIENT_FUNDS/);
  const replay = JSON.parse(query('SET ROLE service_role; ' + debit(keyA, 'PHASE02-A', 6000) + ';'));
  assert.equal(replay.idempotentReplay, true);
  assert.equal(Number(replay.balanceCents), 4000);
  const checks = query("select (public._wallet_ledger_balance_cents('" + user + "')=4000)" +
    " and exists(select 1 from public.wallet_ledger_reconciliation_v2 where user_id='" + user + "' and in_sync and drift_cents=0)" +
    " and (select count(*) from public.wallet_journal_entries_v2 where subject_user_id='" + user + "' and event_type='ledger.consumption')=1" +
    " and not exists(select 1 from public.wallet_journal_entries_v2 where idempotency_key_normalized='" + keyB + "')" +
    " and (select count(*) from public.wallet_transaction_references_v2 where subject_user_id='" + user + "' and reference_kind='ecosystem_purchase')=1");
  assert.equal(checks, 't', 'failed or replayed debit changed journal, references, or canonical cache');
  console.log('CTG real PostgreSQL concurrent canonical debits: PASS');
} finally {
  for (const p of clients) if (p.exitCode === null && p.signalCode === null) p.kill();
}

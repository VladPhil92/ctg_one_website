// Only for the clean, disposable Supabase CI database AFTER baseline recovery.
// Never connect to a configurable URL; never run as an application runtime.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

  // F02B.1: candidate SQL intentionally lives outside migrations and has no API grants.
  const candidate = spawnSync('psql', [...args,
    '-c', "SET ctg.financial_test_target='local-ephemeral-supabase'",
    '-f', fileURLToPath(new URL('./financial-reservation-candidate.sql', import.meta.url))],
    { encoding: 'utf8', timeout: 20000 });
  assert.equal(candidate.status, 0, candidate.error?.message ?? candidate.stderr);
  for (const role of ['anon','authenticated','service_role']) {
    assert.equal(query("select has_schema_privilege('" + role + "','ctg_financial_test','USAGE')"), 'f');
    assert.equal(query("select has_function_privilege('" + role + "','ctg_financial_test.reserve(uuid,text,text,bigint,timestamptz)','EXECUTE')"), 'f');
  }
  const reserve = (rail, key, cents, expiry = '2099-01-01T00:00:00Z') =>
    "select ctg_financial_test.reserve('" + user + "','" + rail + "','" + key + "'," + cents + ",'" + expiry + "')";
  const transition = (id, action, evidence) =>
    "select ctg_financial_test.transition('" + user + "','" + id + "','" + action + "'" +
    (evidence ? ",'test-provider','test-program','" + evidence + "'" : '') + ")";
  function rejected(sql, pattern) {
    const r = spawnSync('psql', [...args, '-c', sql], { encoding: 'utf8', timeout: 15000 });
    assert.notEqual(r.status, 0, 'Expected SQL rejection: ' + sql);
    assert.match(r.stderr, pattern);
  }
  const projected = () => query("select public._wallet_ledger_balance_cents('" + user + "') || ':' || " +
    "ctg_financial_test.pending_balance((select id from public.wallet_accounts_v2 where user_id='" + user +
    "' and account_code='COP_TEST_PENDING')) || ':' || (select in_sync from public.wallet_ledger_reconciliation_v2 where user_id='" + user + "')");
  const h1 = client('ctg-hold-first', 'BEGIN; ' + reserve('card','test-card-01',3000) + "; SELECT 'HOLD_LOCKED';");
  await until(() => h1.state.stdout.includes('HOLD_LOCKED') || h1.state.result, 'reservation lock');
  assert.ok(h1.state.stdout.includes('HOLD_LOCKED'), h1.state.stderr);
  const h2 = client('ctg-hold-retry', reserve('card','test-card-01',3000) + ';');
  const spend = client('ctg-hold-spend', 'SET ROLE service_role; ' + debit('phase02-hold-debit','PHASE02-HOLD',2000) + ';');
  h2.p.stdin.end(); spend.p.stdin.end();
  for (const app of ['ctg-hold-retry','ctg-hold-spend']) {
    await until(() => query("select exists(select 1 from pg_stat_activity where application_name='" + app + "' and wait_event_type='Lock')") === 't',
      app + ' waits on canonical lock');
  }
  h1.p.stdin.end('COMMIT;\n');
  await until(() => h1.state.result && h2.state.result && spend.state.result, 'reservation contention resolution');
  assert.equal(h1.state.result.code, 0, h1.state.stderr);
  assert.equal(h2.state.result.code, 0, h2.state.stderr);
  const hold = h2.state.stdout.trim();
  assert.match(hold, /^[0-9a-f-]{36}$/);
  assert.ok(h1.state.stdout.includes(hold), 'concurrent replay must return original hold');
  assert.notEqual(spend.state.result.code, 0);
  assert.match(spend.state.stderr, /WALLET_COP_INSUFFICIENT_FUNDS/);
  assert.equal(projected(), '1000:3000:true');
  assert.equal(query("select count(*) from ctg_financial_test.holds"), '1');
  rejected(reserve('card','test-card-01',2999), /HOLD_REPLAY_CONFLICT/);
  rejected(reserve('cop_transfer','test-transfer-01',1001), /HOLD_INSUFFICIENT/);
  assert.equal(query(transition(hold,'submit')), hold);
  rejected(transition(hold,'expire'), /HOLD_EXPIRY_INVALID/);
  rejected(transition(hold,'cancel'), /HOLD_CANCEL_EVIDENCE_INVALID/);
  assert.equal(query(transition(hold,'capture','synthetic-settlement-1')), hold);
  assert.equal(query(transition(hold,'capture','synthetic-settlement-1')), hold);
  rejected(transition(hold,'capture','conflicting-settlement'), /HOLD_REPLAY_CONFLICT/);
  rejected(transition(hold,'cancel','synthetic-cancel'), /HOLD_TERMINAL/);
  assert.equal(projected(), '1000:0:true', 'capture may not debit available twice');
  const transfer = query(reserve('cop_transfer','test-transfer-02',500));
  assert.equal(projected(), '500:500:true');
  assert.equal(query(transition(transfer,'cancel')), transfer);
  assert.equal(projected(), '1000:0:true');
  const mutuo = query(reserve('mutuo','test-mutuo-01',500));
  query(transition(mutuo,'submit'));
  rejected(transition(mutuo,'capture','synthetic-settlement-1'), /duplicate key value violates unique constraint/);
  assert.equal(projected(), '500:500:true', 'duplicate provider event must atomically roll back postings');
  query(transition(mutuo,'cancel','synthetic-cancel-2'));
  assert.equal(projected(), '1000:0:true');

  // A second user is seeded independently using the original synthetic-credit fixture.
  const otherUser = '22000000-0000-0000-0000-000000000002';
  const secondFixture = readFileSync(new URL('./financial-ledger-concurrency-fixture.sql', import.meta.url), 'utf8')
    .replace(/^\\set[^\n]*\n/, '')
    .replaceAll(user, otherUser)
    .replaceAll('22000000-0000-4000-8000-000000000010','22000000-0000-4000-8000-000000000020')
    .replaceAll('financial-concurrency@example.invalid','financial-concurrency-second@example.invalid');
  query(secondFixture);
  rejected(transition(hold,'capture','synthetic-settlement-1').replace(user,otherUser), /HOLD_NOT_FOUND/);
  const otherHold = query(reserve('card','test-card-01',1000).replace(user,otherUser));
  query(transition(otherHold,'submit').replace(user,otherUser));
  rejected(transition(otherHold,'capture','synthetic-settlement-1').replace(user,otherUser),
    /duplicate key value violates unique constraint/);
  assert.equal(query("select state from ctg_financial_test.holds where id='" + otherHold + "'"), 'submitted');
  assert.equal(query("select public._wallet_ledger_balance_cents('" + otherUser + "')"), '9000');
  query(transition(otherHold,'cancel','synthetic-other-cancel').replace(user,otherUser));
  assert.equal(query("select public._wallet_ledger_balance_cents('" + otherUser + "')"), '10000');
  const shortHold = query(reserve('card','test-expiring-01',100, query("select (clock_timestamp()+interval '3 seconds')::text")));
  await sleep(3200);
  query(transition(shortHold,'expire'));
  assert.equal(projected(), '1000:0:true');
  const balanced = query("select not exists(select e.id from public.wallet_journal_entries_v2 e " +
    "join public.wallet_journal_postings_v2 p on p.entry_id=e.id where e.source_type='financial_test' " +
    "group by e.id having count(*)<>2 or sum(p.amount_cents)<>0)");
  assert.equal(balanced, 't');
  console.log('CTG F02B.1 isolated SQL reservations, replay and cross-rail contention: PASS');
} finally {
  for (const p of clients) if (p.exitCode === null && p.signalCode === null) p.kill();
}

// Only for the clean, disposable Supabase CI database AFTER baseline recovery.
// Never connect to a configurable URL; never run as an application runtime.
import assert from 'node:assert/strict';
import { syntheticSigner } from './test-financial-provider-envelope.mjs';
import { authorizationSigner } from './test-financial-card-authorization.mjs';
import { statementSigner } from './test-financial-provider-statement.mjs';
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

const audit = () => JSON.parse(query(readFileSync(new URL('./financial-ledger-security-preflight.sql',import.meta.url),'utf8')));
const cleanBoundary=audit();
assert.equal(cleanBoundary.canonicalObjectsPass,true,JSON.stringify(cleanBoundary));
assert.equal(cleanBoundary.protectedRpcsPass,true);
assert.equal(cleanBoundary.sandboxSchemaAbsent,true);
assert.equal(cleanBoundary.ledgerReconciled,true);
assert.equal(cleanBoundary.cacheLeastPrivilege,true,JSON.stringify(cleanBoundary));
// F02B.6: actual tracked migration must establish ACL boundary before fixtures.
assert.equal(cleanBoundary.operationalActivationAuthorized,false);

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
  // Identical retry while the original is still uncommitted must replay, not fail.
  const retry = client('ctg-phase02-retry', 'SET ROLE service_role; ' + debit(keyA, 'PHASE02-A', 6000) + ';');
  retry.p.stdin.end();
  await until(() => retry.state.result || query(
    "select exists(select 1 from pg_stat_activity where application_name='ctg-phase02-retry' and wait_event_type='Lock')") === 't',
    'identical retry blocked on the canonical wallet lock');
  assert.equal(retry.state.result, null, 'identical retry must wait for the original');
  a.p.stdin.end('COMMIT;\n');
  await until(() => a.state.result && b.state.result && retry.state.result, 'settlement of all transactions');
  assert.equal(a.state.result.code, 0, a.state.stderr);
  assert.equal(retry.state.result.code, 0, retry.state.stderr);
  assert.equal(JSON.parse(retry.state.stdout.trim()).idempotentReplay, true);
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

  // F02B.2: amount-aware card settlement, per-original-capture refunds and races.
  for (const role of ['anon','authenticated','service_role']) {
    assert.equal(query("select has_function_privilege('" + role +
      "','ctg_financial_test.settle_card(uuid,uuid,text,bigint,text,text,text,uuid)','EXECUTE')"), 'f');
  }
  const settle = (id, action, amount, ev, original, provider = 'test-provider', program = 'test-program') =>
    "select ctg_financial_test.settle_card('" + user + "','" + id + "','" + action + "'," +
    amount + ",'" + provider + "','" + program + "','" + ev + "'" +
    (original ? ",'" + original + "'" : '') + ")";
  const card = query(reserve('card','test-card-partial-01',600));
  query(transition(card,'submit'));
  assert.equal(projected(), '400:600:true');
  // All three external identity components must match the complete allowed pattern.
  rejected(settle(card,'partial_capture',200,'cap-1!',null), /SETTLEMENT_INVALID/);
  rejected(settle(card,'partial_capture',200,'cap-1',null,'test-provider!'), /SETTLEMENT_INVALID/);
  rejected(settle(card,'partial_capture',200,'cap-1',null,'test-provider','test-program!'), /SETTLEMENT_INVALID/);
  assert.equal(projected(), '400:600:true', 'Rejected provider identities must not alter balances');
  const cap1 = query(settle(card,'partial_capture',200,'cap-1'));
  const cap2 = query(settle(card,'partial_capture',100,'cap-2'));
  assert.equal(projected(), '400:300:true');
  assert.equal(query(settle(card,'partial_capture',200,'cap-1')), cap1);
  rejected(settle(card,'partial_capture',201,'cap-1'), /SETTLEMENT_EVENT_CONFLICT/);
  rejected(settle(card,'partial_capture',301,'cap-over'), /SETTLEMENT_EXCEEDS_REMAINING/);
  rejected(settle(card,'partial_capture',1,'wrong-program',null,'test-provider','other-program'), /SETTLEMENT_PROGRAM_CONFLICT/);
  rejected(settle(card,'refund',100,'refund-too-early',cap1), /SETTLEMENT_REFUND_NOT_CLOSED/);
  rejected(transition(card,'capture','legacy-after-partial'), /HOLD_ADVANCED_SETTLEMENT_ONLY/);
  rejected(transition(card,'cancel','legacy-cancel-after-partial'), /HOLD_ADVANCED_SETTLEMENT_ONLY/);
  rejected(settle(card,'remainder_release',299,'release-wrong'), /SETTLEMENT_RELEASE_MUST_CLOSE/);
  const release = query(settle(card,'remainder_release',300,'release-1'));
  assert.equal(query(settle(card,'remainder_release',300,'release-1')), release);
  assert.equal(projected(), '700:0:true');
  assert.equal(query("select state from ctg_financial_test.holds where id='" + card + "'"), 'partially_captured_closed');
  rejected(settle(card,'partial_capture',1,'late-after-close'), /SETTLEMENT_HOLD_NOT_SUBMITTED/);
  rejected(settle(card,'refund',101,'cap2-over-refund',cap2), /SETTLEMENT_REFUND_EXCEEDS_CAPTURE/);
  // Test competing refund retries while the first transaction still owns the wallet lock.
  const rr1 = client('ctg-refund-first','BEGIN; ' + settle(card,'refund',100,'refund-1',cap1) + "; SELECT 'REFUND_LOCKED';");
  await until(() => rr1.state.stdout.includes('REFUND_LOCKED') || rr1.state.result,'refund lock');
  assert.ok(rr1.state.stdout.includes('REFUND_LOCKED'),rr1.state.stderr);
  const rr2 = client('ctg-refund-retry',settle(card,'refund',100,'refund-1',cap1)+';');
  rr2.p.stdin.end();
  await until(() => query("select exists(select 1 from pg_stat_activity where application_name='ctg-refund-retry' and wait_event_type='Lock')") === 't','refund retry lock');
  rr1.p.stdin.end('COMMIT;\n');
  await until(() => rr1.state.result && rr2.state.result,'refund retry completion');
  assert.equal(rr1.state.result.code,0,rr1.state.stderr);
  assert.equal(rr2.state.result.code,0,rr2.state.stderr);
  assert.ok(rr1.state.stdout.includes(rr2.state.stdout.trim()));
  assert.equal(projected(),'800:0:true');
  rejected(settle(card,'refund',101,'ref-over-remaining',cap1), /SETTLEMENT_REFUND_EXCEEDS_CAPTURE/);
  rejected(settle(card,'refund',100,'refund-1',cap2), /SETTLEMENT_EVENT_CONFLICT/);
  query(settle(card,'refund',100,'refund-2',cap1));
  query(settle(card,'refund',100,'refund-3',cap2));
  assert.equal(projected(),'1000:0:true');

  // Capture wins; the stale all-remaining release must not consume another hold.
  const race = query(reserve('card','test-card-race-01',400));
  query(transition(race,'submit'));
  const keep = query(reserve('card','test-card-keep-01',100));
  const c1 = client('ctg-capture-first','BEGIN; ' + settle(race,'partial_capture',200,'race-capture') + "; SELECT 'CAPTURE_LOCKED';");
  await until(() => c1.state.stdout.includes('CAPTURE_LOCKED') || c1.state.result,'capture lock');
  assert.ok(c1.state.stdout.includes('CAPTURE_LOCKED'),c1.state.stderr);
  const c2 = client('ctg-release-second',settle(race,'remainder_release',400,'race-release')+';');
  c2.p.stdin.end();
  await until(() => query("select exists(select 1 from pg_stat_activity where application_name='ctg-release-second' and wait_event_type='Lock')") === 't','release waits on capture');
  c1.p.stdin.end('COMMIT;\n');
  await until(() => c1.state.result && c2.state.result,'capture/release race');
  assert.equal(c1.state.result.code,0,c1.state.stderr);
  assert.notEqual(c2.state.result.code,0);
  assert.match(c2.state.stderr,/SETTLEMENT_EXCEEDS_REMAINING/);
  assert.equal(projected(),'500:300:true');
  query(settle(race,'remainder_release',200,'race-release-reconciled'));
  assert.equal(projected(),'700:100:true');
  query(transition(keep,'cancel'));
  const raceCapture = query("select event_id from ctg_financial_test.events where hold_id='" + race + "' and action='partial_capture'");
  query(settle(race,'refund',200,'race-refund',raceCapture));
  assert.equal(projected(),'1000:0:true');

  // Release wins; a late presentation must fail closed rather than create a fresh debit.
  const late = query(reserve('card','test-card-race-02',100));
  query(transition(late,'submit'));
  const l1 = client('ctg-release-first','BEGIN; ' + settle(late,'remainder_release',100,'late-release') + "; SELECT 'RELEASE_LOCKED';");
  await until(() => l1.state.stdout.includes('RELEASE_LOCKED') || l1.state.result,'release lock');
  assert.ok(l1.state.stdout.includes('RELEASE_LOCKED'),l1.state.stderr);
  const l2 = client('ctg-capture-second',settle(late,'partial_capture',100,'late-capture')+';');
  l2.p.stdin.end();
  await until(() => query("select exists(select 1 from pg_stat_activity where application_name='ctg-capture-second' and wait_event_type='Lock')") === 't','capture waits on release');
  l1.p.stdin.end('COMMIT;\n');
  await until(() => l1.state.result && l2.state.result,'release/capture race');
  assert.equal(l1.state.result.code,0,l1.state.stderr);
  assert.notEqual(l2.state.result.code,0);
  assert.match(l2.state.stderr,/SETTLEMENT_HOLD_NOT_SUBMITTED/);
  assert.equal(projected(),'1000:0:true');
  // Submission remains funded even when its local expiry passes.
  const elapsed = query(reserve('card','test-card-elapsed',100,query("select (clock_timestamp()+interval '5 seconds')::text")));
  query(transition(elapsed,'submit'));
  await sleep(5200);
  rejected(transition(elapsed,'expire'),/HOLD_EXPIRY_INVALID/);
  const elapsedCapture = query(settle(elapsed,'partial_capture',100,'elapsed-funded'));
  assert.equal(projected(),'900:0:true');
  query(settle(elapsed,'refund',100,'elapsed-refund',elapsedCapture));
  assert.equal(projected(),'1000:0:true');
  // Cross-account identity and event-scope checks across both settlement versions.
  const otherCard = query(reserve('card','test-card-advanced-other',100).replace(user,otherUser));
  query(transition(otherCard,'submit').replace(user,otherUser));
  rejected(settle(otherCard,'partial_capture',100,'cap-1').replace(user,otherUser), /SETTLEMENT_EVENT_CONFLICT/);
  rejected(settle(otherCard,'partial_capture',100,'synthetic-settlement-1').replace(user,otherUser), /SETTLEMENT_EVENT_CONFLICT/);
  query(settle(otherCard,'remainder_release',100,'other-advanced-release').replace(user,otherUser));
  assert.equal(query("select public._wallet_ledger_balance_cents('" + otherUser + "')"),'10000');
  console.log('CTG F02B.2 partial capture, scoped refunds and real settlement races: PASS');

  // F02B.3: signed synthetic intake, durable inbox and settlement reconciliation.
  const inboxSetup = spawnSync('psql',[...args,'-c',"SET ctg.financial_test_target='local-ephemeral-supabase'",
    '-f',fileURLToPath(new URL('./financial-provider-inbox-candidate.sql',import.meta.url))],
    {encoding:'utf8',timeout:20000});
  assert.equal(inboxSetup.status,0,inboxSetup.error?.message ?? inboxSetup.stderr);
  for(const role of ['anon','authenticated','service_role']){
    for(const fn of ['accept_test_event(text,text,text,bigint,text,text)','process_test_event(text)','bind_test_authorization(uuid,uuid,text)']){
      assert.equal(query("select has_function_privilege('"+role+"','ctg_financial_test."+fn+"','EXECUTE')"),'f');
    }
    assert.equal(query("select has_table_privilege('"+role+"','ctg_financial_test.provider_inbox','SELECT')"),'f');
  }
  const issuer=syntheticSigner();
  const quote = value => value===null?'null':"'"+String(value).replaceAll("'","''")+"'";
  const accept = e => "select ctg_financial_test.accept_test_event("+[
    e.eventId,e.authorizationRef,e.kind,e.amountCents,e.originalEventId,e.bodyDigest
  ].map(quote).join(',')+")";
  const receipt = (overrides) => issuer.verify(issuer.sign(overrides));
  const processEvent = id => "select ctg_financial_test.process_test_event("+quote(id)+")";
  const bindAuthorization=(owner,id,ref)=>"select ctg_financial_test.bind_test_authorization("+[owner,id,ref].map(quote).join(',')+")";
  const providerCard=query(reserve('card','provider-inbox-card-01',600));
  query(transition(providerCard,'submit'));
  const cap=receipt({eventId:'issuer-cap-1',authorizationRef:'issuer-auth-1',amountCents:400});
  assert.equal(query(accept(cap)),'pending');
  assert.equal(query(processEvent(cap.eventId)),'pending');
  assert.equal(projected(),'400:600:true');
  rejected(bindAuthorization(otherUser,providerCard,cap.authorizationRef),/AUTHORIZATION_HOLD_INVALID/);
  query(bindAuthorization(user,providerCard,cap.authorizationRef));
  const refund=receipt({eventId:'issuer-refund-1',authorizationRef:cap.authorizationRef,kind:'refund',amountCents:100,originalEventId:cap.eventId});
  query(accept(refund));
  assert.equal(query(processEvent(refund.eventId)),'pending');
  assert.equal(query("select reason from ctg_financial_test.provider_inbox where evidence='issuer-refund-1'"),'original_pending');
  const workerA=client('ctg-inbox-first','BEGIN; '+processEvent(cap.eventId)+"; SELECT 'INBOX_LOCKED';");
  await until(()=>workerA.state.stdout.includes('INBOX_LOCKED')||workerA.state.result,'inbox worker lock');
  assert.ok(workerA.state.stdout.includes('INBOX_LOCKED'),workerA.state.stderr);
  const workerB=client('ctg-inbox-retry',processEvent(cap.eventId)+';');
  workerB.p.stdin.end();
  await until(()=>query("select exists(select 1 from pg_stat_activity where application_name='ctg-inbox-retry' and wait_event_type='Lock')")==='t','second inbox worker waits');
  workerA.p.stdin.end('COMMIT;\n');
  await until(()=>workerA.state.result&&workerB.state.result,'inbox workers finish');
  assert.equal(workerA.state.result.code,0,workerA.state.stderr);
  assert.equal(workerB.state.result.code,0,workerB.state.stderr);
  assert.equal(workerB.state.stdout.trim(),'applied');
  assert.equal(projected(),'400:200:true');
  assert.equal(query(accept(cap)),'applied');
  rejected(accept(receipt({eventId:cap.eventId,authorizationRef:cap.authorizationRef,amountCents:399})),/PROVIDER_EVENT_CONFLICT/);
  assert.equal(query(processEvent(refund.eventId)),'pending');
  assert.equal(query("select reason from ctg_financial_test.provider_inbox where evidence='issuer-refund-1'"),'authorization_not_closed');
  const releaseReceipt=receipt({eventId:'issuer-release-1',authorizationRef:cap.authorizationRef,kind:'release',amountCents:200});
  query(accept(releaseReceipt));
  assert.equal(query(processEvent(releaseReceipt.eventId)),'applied');
  assert.equal(query(processEvent(refund.eventId)),'applied');
  assert.equal(projected(),'700:0:true');
  const dispute=receipt({eventId:'issuer-dispute-1',authorizationRef:cap.authorizationRef,kind:'dispute',amountCents:100,originalEventId:cap.eventId});
  query(accept(dispute));
  assert.equal(query(processEvent(dispute.eventId)),'review');
  const lateReceipt=receipt({eventId:'issuer-late-1',authorizationRef:cap.authorizationRef,amountCents:1});
  query(accept(lateReceipt));
  assert.equal(query(processEvent(lateReceipt.eventId)),'review');
  assert.equal(projected(),'700:0:true','dispute and late capture cannot change balance');
  const foreignCard=query(reserve('card','provider-inbox-other-01',100).replace(user,otherUser));
  query(transition(foreignCard,'submit').replace(user,otherUser));
  rejected(bindAuthorization(otherUser,foreignCard,cap.authorizationRef),/duplicate key/);
  query(bindAuthorization(otherUser,foreignCard,'issuer-auth-other'));
  const wrongRefund=receipt({eventId:'issuer-foreign-refund',authorizationRef:'issuer-auth-other',kind:'refund',amountCents:1,originalEventId:cap.eventId});
  query(accept(wrongRefund));
  assert.equal(query(processEvent(wrongRefund.eventId)),'review');
  const closeOther=receipt({eventId:'issuer-other-release',authorizationRef:'issuer-auth-other',kind:'release',amountCents:100});
  query(accept(closeOther));
  assert.equal(query(processEvent(closeOther.eventId)),'applied');
  assert.equal(query("select public._wallet_ledger_balance_cents('"+otherUser+"')"),'10000');
  assert.equal(query("select count(*) from ctg_financial_test.provider_reconciliation where reconciliation_state='matched'"),'4');
  assert.equal(query("select count(*) from ctg_financial_test.provider_reconciliation where reconciliation_state='review'"),'3');
  assert.equal(query("select count(*) from ctg_financial_test.provider_reconciliation where reconciliation_state='drift'"),'0');
  assert.equal(query("select count(*) from ctg_financial_test.events where provider='ctg-test-issuer'"),'4');
  console.log('CTG F02B.3 synthetic inbox, concurrent application and reconciliation: PASS');

  // F02B.4: independently signed cumulative statements, bidirectional
  // comparison, manual-attention alerts and bounded recovery.
  const statementSetup=spawnSync('psql',[...args,'-c',"SET ctg.financial_test_target='local-ephemeral-supabase'",
    '-f',fileURLToPath(new URL('./financial-provider-statement-candidate.sql',import.meta.url))],
    {encoding:'utf8',timeout:20000});
  assert.equal(statementSetup.status,0,statementSetup.error?.message??statementSetup.stderr);
  for(const role of ['anon','authenticated','service_role']){
    for(const fn of ['accept_test_statement(text,text,text[],jsonb,numeric,numeric)','retry_one_test_event()']){
      assert.equal(query("select has_function_privilege('"+role+"','ctg_financial_test."+fn+"','EXECUTE')"),'f');
    }
    assert.equal(query("select has_table_privilege('"+role+"','ctg_financial_test.provider_statements','SELECT')"),'f');
  }
  const statementIssuer=statementSigner();
  const line=e=>({eventId:e.eventId,authorizationRef:e.authorizationRef,
    kind:e.kind,amountCents:e.amountCents,originalEventId:e.originalEventId});
  const statement=(batch,scope,rows)=>statementIssuer.check(statementIssuer.encode(statementIssuer.make(batch,scope,rows)));
  const acceptStatement=m=>"select ctg_financial_test.accept_test_statement("+[
    quote(m.batchId),quote(m.bodyDigest),'array['+m.scope.map(quote).join(',')+']::text[]',
    quote(JSON.stringify(m.records))+'::jsonb',quote(m.totals.captureCents),quote(m.totals.refundCents)
  ].join(',')+")";
  const recon=(batch,event)=>query("select reconciliation_state from ctg_financial_test.statement_reconciliation where batch_id="+quote(batch)+" and evidence="+quote(event));
  const initialBalance=projected();
  const matchedStatement=statement('batch-matched',[cap.authorizationRef],[line(cap),line(refund)]);
  assert.equal(query(acceptStatement(matchedStatement)),'accepted');
  assert.equal(query(acceptStatement(matchedStatement)),'replay');
  assert.equal(recon('batch-matched',cap.eventId),'matched');
  assert.equal(recon('batch-matched',refund.eventId),'matched');
  assert.equal(recon('batch-matched',lateReceipt.eventId),'unlisted_review');
  assert.equal(query("select scope_state from ctg_financial_test.statement_scope_status where batch_id='batch-matched'"),'scope_closed');
  rejected(acceptStatement(statement('batch-matched',[cap.authorizationRef],[line(cap)])),/STATEMENT_BATCH_CONFLICT/);
  const mismatch=statement('batch-difference',[cap.authorizationRef],[{...line(cap),amountCents:399},
    {...line(cap),eventId:'issuer-unknown-statement',amountCents:15}]);
  assert.equal(query(acceptStatement(mismatch)),'accepted');
  assert.equal(recon('batch-difference',cap.eventId),'detail_mismatch');
  assert.equal(recon('batch-difference',refund.eventId),'ledger_only');
  assert.equal(recon('batch-difference','issuer-unknown-statement'),'statement_only');
  const forgedTotals={...matchedStatement,batchId:'batch-invalid-total',totals:{captureCents:'401',refundCents:'100'}};
  rejected(acceptStatement(forgedTotals),/STATEMENT_TOTAL_MISMATCH/);
  assert.equal(query("select count(*) from ctg_financial_test.provider_statements where batch_id='batch-invalid-total'"),'0');
  assert.equal(projected(),initialBalance,'statement ingestion is read-only financially');
  assert.equal(query("select attention from ctg_financial_test.provider_attention where evidence='issuer-dispute-1'"),'manual_review');

  // A signed receipt with an unavailable authorization remains pending;
  // a statement alone cannot create a posting or establish ownership.
  const recoverCard=query(reserve('card','provider-recover-card-01',100));
  query(transition(recoverCard,'submit'));
  const recover=receipt({eventId:'issuer-recover-1',authorizationRef:'issuer-auth-recover',amountCents:100});
  const recoverStatement=statement('batch-recover',[recover.authorizationRef],[line(recover)]);
  query(acceptStatement(recoverStatement));
  assert.equal(recon('batch-recover',recover.eventId),'statement_only');
  assert.equal(query("select scope_state from ctg_financial_test.statement_scope_status where batch_id='batch-recover'"),'scope_unbound');
  query(accept(recover));
  assert.equal(recon('batch-recover',recover.eventId),'receipt_pending');
  const retryOne="select ctg_financial_test.retry_one_test_event()";
  assert.equal(query(retryOne),recover.eventId+':pending');
  assert.equal(query(retryOne),'idle','backoff prevents a tight retry loop');
  query(bindAuthorization(user,recoverCard,recover.authorizationRef));
  assert.equal(query("select scope_state from ctg_financial_test.statement_scope_status where batch_id='batch-recover'"),'scope_open');
  // Move the disposable fixture's retry deadline into the past; no real sleep.
  const due=id=>query("update ctg_financial_test.provider_inbox set next_retry_at=clock_timestamp()-interval '1 second' where evidence="+quote(id));
  due(recover.eventId);
  const retryA=client('ctg-recovery-first','BEGIN; '+retryOne+"; SELECT 'RECOVERY_LOCKED';");
  await until(()=>retryA.state.stdout.includes('RECOVERY_LOCKED')||retryA.state.result,'recovery worker lock');
  assert.ok(retryA.state.stdout.includes('RECOVERY_LOCKED'),retryA.state.stderr);
  const retryB=client('ctg-recovery-second',retryOne+';');
  retryB.p.stdin.end();
  await until(()=>retryB.state.result,'skip locked worker exits');
  assert.equal(retryB.state.result.code,0,retryB.state.stderr);
  assert.equal(retryB.state.stdout.trim(),'idle');
  retryA.p.stdin.end('COMMIT;\n');
  await until(()=>retryA.state.result,'recovery commit');
  assert.equal(retryA.state.result.code,0,retryA.state.stderr);
  assert.ok(retryA.state.stdout.includes(recover.eventId+':applied'));
  assert.equal(recon('batch-recover',recover.eventId),'matched');
  assert.equal(query("select retry_attempts from ctg_financial_test.provider_inbox where evidence='issuer-recover-1'"),'2');
  assert.equal(projected(),'600:0:true');
  const recoverRefund=receipt({eventId:'issuer-recover-refund',authorizationRef:recover.authorizationRef,kind:'refund',amountCents:100,originalEventId:recover.eventId});
  query(accept(recoverRefund));assert.equal(query(processEvent(recoverRefund.eventId)),'applied');
  assert.equal(projected(),initialBalance);
  assert.equal(recon('batch-recover',recoverRefund.eventId),'ledger_only','later cash event requires updated statement comparison');
  const exhausted=receipt({eventId:'issuer-unbound-exhausted',authorizationRef:'issuer-auth-unbound',amountCents:1});
  query(accept(exhausted));
  for(let i=0;i<3;i++){
    due(exhausted.eventId);
    assert.equal(query(retryOne),exhausted.eventId+':pending');
  }
  due(exhausted.eventId);
  assert.equal(query(retryOne),'idle');
  assert.equal(query("select attention from ctg_financial_test.provider_attention where evidence='issuer-unbound-exhausted'"),'retry_exhausted');
  assert.equal(projected(),initialBalance);
  // Direct fixture-only journal event bypasses the inbox: do not let an
  // empty statement hide an orphan posting even if the journal balances.
  const orphanHold=query(reserve('card','provider-orphan-fixture',50));
  query(transition(orphanHold,'submit'));
  query(bindAuthorization(user,orphanHold,'issuer-auth-orphan'));
  const orphanEvent=query(settle(orphanHold,'partial_capture',50,'issuer-orphan-cap',null,'ctg-test-issuer','test-program-01'));
  const orphanStatement=statement('batch-orphan',['issuer-auth-orphan'],[]);
  query(acceptStatement(orphanStatement));
  assert.equal(recon('batch-orphan','issuer-orphan-cap'),'orphan_ledger');
  query(settle(orphanHold,'refund',50,'issuer-orphan-refund',orphanEvent,'ctg-test-issuer','test-program-01'));
  assert.equal(recon('batch-orphan','issuer-orphan-refund'),'orphan_ledger');
  assert.equal(projected(),initialBalance);
  console.log('CTG F02B.4 signed statement comparison and bounded recovery: PASS');

  // F02B.5: prove compatibility-cache least privilege in this disposable DB.
  // Clean migration history and deployed ACLs need not match. Reproduce the
  // observed production grants only on the disposable fixture so the candidate
  // must remove the excessive privileges while preserving an existing read grant.
  // Never add SELECT as part of the hardening candidate itself.
  const cleanCache=audit();
  assert.equal(cleanCache.cacheEvidence.rls,true);
  assert.equal(cleanCache.cacheEvidence.no_write_policy,true);
  assert.equal(query("select count(*) from auth.users"),'2','ACL fixture requires only the two synthetic identities');
  assert.equal(query("select count(*) from auth.users where id in ("+quote(user)+","+quote(otherUser)+")"),'2');
  assert.equal(cleanCache.sandboxSchemaAbsent,false);
  const servicePrivileges=()=>query("select string_agg(priv||':'||has_table_privilege('service_role','public.wallets',priv)::text,',' order by priv) from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) priv");
  const serviceBeforeFixture=servicePrivileges();
  query("begin; grant select, maintain on table public.wallets to anon; "+
    "grant select, insert, update, delete, maintain on table public.wallets to authenticated; commit;");
  const beforeHardening=audit();
  assert.equal(beforeHardening.cacheLeastPrivilege,false,'production-like ACL fixture must expose the scoped gap');
  for(const grant of ['anon_read','auth_read','auth_write','anon_maintain','auth_maintain']){
    assert.equal(beforeHardening.cacheEvidence[grant],true,'missing fixture grant: '+grant);
  }
  assert.equal(beforeHardening.canonicalObjectsPass,true);
  assert.equal(beforeHardening.protectedRpcsPass,true);
  assert.equal(beforeHardening.ledgerReconciled,true);
  assert.equal(beforeHardening.sandboxSchemaAbsent,false);
  const servicesBefore=servicePrivileges();
  assert.equal(servicesBefore,serviceBeforeFixture,'fixture must not modify server grants');
  const balanceBefore=projected();
  const noGuard=spawnSync('psql',[...args,'-f',fileURLToPath(new URL('./financial-wallet-cache-hardening-candidate.sql',import.meta.url))],{encoding:'utf8',timeout:15000});
  assert.notEqual(noGuard.status,0);
  assert.match(noGuard.stderr,/FINANCIAL_TEST_TARGET_REQUIRED/);
  assert.deepEqual(audit().cacheEvidence,beforeHardening.cacheEvidence,'unguarded candidate must leave fixture privileges unchanged');
  const hardening=spawnSync('psql',[...args,'-c',"SET ctg.financial_test_target='local-ephemeral-supabase'",
    '-f',fileURLToPath(new URL('./financial-wallet-cache-hardening-candidate.sql',import.meta.url))],{encoding:'utf8',timeout:15000});
  assert.equal(hardening.status,0,hardening.error?.message??hardening.stderr);
  const afterHardening=audit();
  assert.equal(afterHardening.cacheLeastPrivilege,true,JSON.stringify(afterHardening));
  assert.equal(afterHardening.canonicalObjectsPass,true);
  assert.equal(afterHardening.protectedRpcsPass,true);
  assert.equal(afterHardening.ledgerReconciled,true);
  assert.equal(afterHardening.operationalActivationAuthorized,false);
  assert.equal(servicesBefore,servicePrivileges(),'existing server wallet privileges must remain unchanged');
  assert.equal(projected(),balanceBefore,'privilege hardening must not change the balance');
  // Read-own remains accessible, cross-account data and mutations are blocked.
  const asUser=(id,sql)=>"SET ROLE authenticated; SET request.jwt.claim.sub="+quote(id)+
    "; SET request.jwt.claims="+quote(JSON.stringify({sub:id,role:'authenticated'}))+"; "+sql;
  for(const owner of [user,otherUser]){
    assert.equal(query(asUser(owner,"select count(*) from public.wallets where user_id="+quote(owner))),'1');
    const foreign=owner===user?otherUser:user;
    assert.equal(query(asUser(owner,"select count(*) from public.wallets where user_id="+quote(foreign))),'0');
    assert.equal(query(asUser(owner,"select count(*) from public.wallet_balance_compatibility_v2 where user_id="+quote(foreign))),'0');
    assert.equal(query(asUser(owner,"select count(*) from public.wallet_balance_compatibility_v2 where user_id="+quote(owner))),'1');
    rejected(asUser(owner,"update public.wallets set balance_cents=0 where user_id="+quote(owner)),/permission denied/);
  }
  rejected("SET ROLE anon; select count(*) from public.wallets",/permission denied/);
  // Canonical server posting still works using exactly the established path.
  const expectedAvailable=Number(balanceBefore.split(':')[0])-100;
  const afterDebit=JSON.parse(query("SET ROLE service_role; "+debit('phase02b5-post-hardening','PHASE02B5-TEST',100)+";"));
  assert.equal(Number(afterDebit.balanceCents),expectedAvailable);
  assert.equal(projected(),expectedAvailable+':0:true');
  assert.equal(audit().ledgerReconciled,true);
  console.log('CTG F02B.5 catalog evidence, least privilege and actual role isolation: PASS');
  console.log('CTG F02B.6 tracked migration establishes clean-stack ACL contract and preserves canonical posting: PASS');
  // F02B.8: provider-side synthetic decision with immutable decline replay,
  // internal card mapping, real wallet contention and settlement integration.
  const authFile=fileURLToPath(new URL('./financial-card-authorization-candidate.sql',import.meta.url));
  const unguardedAuth=spawnSync('psql',[...args,'-f',authFile],{encoding:'utf8',timeout:15000});
  assert.notEqual(unguardedAuth.status,0);
  assert.match(unguardedAuth.stderr,/FINANCIAL_TEST_TARGET_REQUIRED/);
  const authSetup=spawnSync('psql',[...args,'-c',"SET ctg.financial_test_target='local-ephemeral-supabase'",'-f',authFile],{encoding:'utf8',timeout:20000});
  assert.equal(authSetup.status,0,authSetup.error?.message??authSetup.stderr);
  for(const role of ['anon','authenticated','service_role']){
    assert.equal(query("select has_function_privilege('"+role+"','ctg_financial_test.decide_test_authorization(text,text,bigint,timestamptz,text)','EXECUTE')"),'f');
    assert.equal(query("select has_table_privilege('"+role+"','ctg_financial_test.authorization_decisions','SELECT')"),'f');
    rejected("SET ROLE "+role+"; select count(*) from ctg_financial_test.test_cards",/permission denied/);
  }
  query("insert into ctg_financial_test.test_cards(card_ref,owner_id,enabled,eligible,max_authorization_cents) values "+
    "('test-card-main',"+quote(user)+",true,true,1000000),('test-card-second',"+quote(user)+",true,true,1000000),"+
    "('test-card-disabled',"+quote(user)+",false,true,1000000),('test-card-ineligible',"+quote(user)+",true,false,1000000),"+
    "('test-card-limit',"+quote(user)+",true,true,1),('test-card-other',"+quote(otherUser)+",true,true,1000000)");
  const authSigner=authorizationSigner();
  const signedAuth=overrides=>authSigner.verify(authSigner.sign(overrides));
  const decisionSql=r=>"select ctg_financial_test.decide_test_authorization("+[
    quote(r.authorizationRef),quote(r.cardRef),r.amountCents,"to_timestamp("+r.expiresAt+")",quote(r.bodyDigest)].join(',')+")";
  const decide=r=>JSON.parse(query(decisionSql(r)));
  const authBaseline=projected();
  const baselineCents=Number(authBaseline.split(':')[0]);
  assert.ok(baselineCents>=2);
  const debitCents=Math.floor(baselineCents/2)+1;
  const aReq=signedAuth({authorizationRef:'auth8-competing-1',cardRef:'test-card-main',amountCents:debitCents});
  const bReq=signedAuth({authorizationRef:'auth8-competing-2',cardRef:'test-card-second',amountCents:debitCents});
  const started=client('ctg-auth8-first','BEGIN; '+decisionSql(aReq)+"; SELECT 'AUTH8_LOCKED';");
  await until(()=>started.state.stdout.includes('AUTH8_LOCKED')||started.state.result,'first authorization holds wallet');
  assert.ok(started.state.stdout.includes('AUTH8_LOCKED'),started.state.stderr);
  const same=client('ctg-auth8-replay',decisionSql(aReq)+';');
  const competing=client('ctg-auth8-competing',decisionSql(bReq)+';');
  same.p.stdin.end(); competing.p.stdin.end();
  for(const application of ['ctg-auth8-replay','ctg-auth8-competing']){
    await until(()=>query("select exists(select 1 from pg_stat_activity where application_name="+quote(application)+" and wait_event_type='Lock')")==='t',application+' lock');
  }
  started.p.stdin.end('COMMIT;\n');
  await until(()=>started.state.result&&same.state.result&&competing.state.result,'authorization decisions commit');
  for(const worker of [started,same,competing])assert.equal(worker.state.result.code,0,worker.state.stderr);
  const approved=JSON.parse(started.state.stdout.split('\n')[0]);
  assert.deepEqual(approved,{authorizationRef:aReq.authorizationRef,decision:'approved',reason:'approved'});
  assert.deepEqual(JSON.parse(same.state.stdout.trim()),approved);
  const declined=JSON.parse(competing.state.stdout.trim());
  assert.deepEqual(declined,{authorizationRef:bReq.authorizationRef,decision:'declined',reason:'insufficient_funds'});
  assert.equal(projected(),(baselineCents-debitCents)+':'+debitCents+':true');
  rejected(decisionSql(signedAuth({authorizationRef:aReq.authorizationRef,cardRef:'test-card-other',amountCents:debitCents})),/AUTH8_REPLAY_CONFLICT/);
  rejected(decisionSql(signedAuth({authorizationRef:aReq.authorizationRef,cardRef:aReq.cardRef,amountCents:debitCents+1})),/AUTH8_REPLAY_CONFLICT/);
  assert.equal(query("select count(*) from ctg_financial_test.authorization_decisions where decision='approved'"),'1');
  for(const [i,cardRef,reason,expiresAt] of [
    [1,'test-card-unknown','unknown_card',authSigner.nowSeconds+120],
    [2,'test-card-disabled','card_disabled',authSigner.nowSeconds+120],
    [3,'test-card-ineligible','not_eligible',authSigner.nowSeconds+120],
    [4,'test-card-limit','limit_exceeded',authSigner.nowSeconds+120],
    [5,'test-card-main','expired',authSigner.nowSeconds-1],
  ]){
    const request=signedAuth({authorizationRef:'auth8-decline-'+i,cardRef,amountCents:2,expiresAt});
    assert.deepEqual(decide(request),{authorizationRef:request.authorizationRef,decision:'declined',reason});
  }
  assert.equal(projected(),(baselineCents-debitCents)+':'+debitCents+':true','declines cannot post funds');
  // A decline cannot be converted into a settlement by signed capture alone.
  const declinedCapture=receipt({eventId:'issuer-auth8-declined-cap',authorizationRef:bReq.authorizationRef,amountCents:1});
  query(accept(declinedCapture));
  assert.equal(query(processEvent(declinedCapture.eventId)),'pending');
  assert.equal(projected(),(baselineCents-debitCents)+':'+debitCents+':true');
  const releaseAuth=receipt({eventId:'issuer-auth8-release',authorizationRef:aReq.authorizationRef,kind:'release',amountCents:debitCents});
  query(accept(releaseAuth));assert.equal(query(processEvent(releaseAuth.eventId)),'applied');
  assert.equal(projected(),authBaseline);
  assert.deepEqual(decide(bReq),declined,'decline must remain a decline even after funding is available');
  assert.deepEqual(decide(aReq),approved,'approved replay after release must not reserve twice');
  assert.equal(projected(),authBaseline);
  assert.equal(query("select count(*) from ctg_financial_test.authorization_decision_consistency where not consistent"),'0');
  assert.equal(query("select count(*) from ctg_financial_test.authorization_decisions"),'7');
  assert.equal(audit().ledgerReconciled,true);
  console.log('CTG F02B.8 signed authorization, atomic approval, durable decline and release: PASS');
  const balanced = query("select not exists(select e.id from public.wallet_journal_entries_v2 e " +
    "join public.wallet_journal_postings_v2 p on p.entry_id=e.id where e.source_type='financial_test' " +
    "group by e.id having count(*)<>2 or sum(p.amount_cents)<>0)");
  assert.equal(balanced, 't');
  console.log('CTG F02B.1 isolated SQL reservations, replay and cross-rail contention: PASS');
} finally {
  for (const p of clients) if (p.exitCode === null && p.signalCode === null) p.kill();
}

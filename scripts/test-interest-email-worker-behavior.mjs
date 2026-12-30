// Behavioral tests for the notice-email worker core, with fake Supabase client and fake provider (no network).
import assert from 'node:assert/strict';
import { buildQueues, processQueue, runAllQueues, retryAfterSeconds, sweepShareReservations, sweepExpiredPisaoLoans, sweepExpiredVantageData, sweepExpiredWithdrawals, DEFAULT_RETRY_SECONDS } from './lib/interest-email-core.mjs';

const queues = buildQueues('https://ctgone.test');
const interest = queues.find((q) => q.name === 'interest');
const topup = queues.find((q) => q.name === 'wallet_topup');

function fakeClient({ claims = {}, users = {}, claimErrors = {} } = {}) {
  const calls = [];
  return {
    calls,
    rpc: async (fn, args) => {
      calls.push({ fn, args });
      if (claimErrors[fn]) return { data: null, error: claimErrors[fn] };
      if (fn.startsWith('claim_')) return { data: claims[fn] ?? [], error: null };
      return { data: null, error: null };
    },
    auth: { admin: { getUserById: async (id) => ({ data: { user: users[id] }, error: users[id] ? null : { message: 'nf' } }) } },
  };
}
const resp = (status, body = {}, headers = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body, headers: { get: (k) => headers[k.toLowerCase()] ?? null } });
const base = { resendKey: 'k', from: 'a@b.c', limit: 25 };
const row = (id, uid = 'u1') => ({ id, lease_token: `t-${id}`, recipient_user_id: uid });
const user = { u1: { email: 'x@y.z', user_metadata: {} }, u2: { email: 'o@y.z', user_metadata: { dashboard_preferences: { emailInterestNotices: false } } } };

// 1. Happy path: sends once with idempotency key, completes with provider id, link goes to activity center.
{
  const sent = [];
  const client = fakeClient({ claims: { claim_investment_interest_emails: [row('r1')] }, users: user });
  const r = await processQueue(interest, { ...base, client, fetchImpl: async (url, init) => { sent.push({ url, init }); return resp(200, { id: 'm1' }); } });
  assert.deepEqual(r, { claimed: 1, sent: 1, skipped: 0, failed: 0 });
  assert.equal(sent[0].init.headers['Idempotency-Key'], 'interest-email-r1');
  assert.ok(sent[0].init.signal, 'provider call must carry a timeout signal');
  assert.ok(JSON.parse(sent[0].init.body).text.includes('/dashboard/actividad?origen=correo&area=invest'));
  assert.ok(client.calls.some((c) => c.fn === 'complete_investment_interest_email' && c.args.p_provider_message_id === 'm1'));
}

// 2. Opt-out never calls the provider.
{
  let called = 0;
  const client = fakeClient({ claims: { claim_investment_interest_emails: [row('r2', 'u2')] }, users: user });
  const r = await processQueue(interest, { ...base, client, fetchImpl: async () => { called += 1; return resp(200); } });
  assert.equal(called, 0);
  assert.equal(r.skipped, 1);
}

// 3. 429 with Retry-After backs off as the provider asked (bounded); 5xx without header uses default; 4xx uses default.
{
  const client = fakeClient({ claims: { claim_investment_interest_emails: [row('a'), row('b'), row('c')] }, users: user });
  const answers = [resp(429, {}, { 'retry-after': '900' }), resp(503), resp(422)];
  const r = await processQueue(interest, { ...base, client, fetchImpl: async () => answers.shift() });
  assert.equal(r.failed, 3);
  const fails = client.calls.filter((c) => c.fn === 'fail_investment_interest_email').map((c) => c.args.p_retry_after_seconds);
  assert.deepEqual(fails, [900, DEFAULT_RETRY_SECONDS, DEFAULT_RETRY_SECONDS]);
}
assert.equal(retryAfterSeconds(resp(429, {}, { 'retry-after': '999999' })), 3600);
assert.equal(retryAfterSeconds(resp(429, {}, { 'retry-after': '1' })), 60);
assert.equal(retryAfterSeconds(resp(429, {}, { 'retry-after': 'soon' })), DEFAULT_RETRY_SECONDS);

// 4. A network error or timeout on one row fails only that row; the next row still goes out.
{
  const client = fakeClient({ claims: { claim_investment_interest_emails: [row('n1'), row('n2')] }, users: user });
  let n = 0;
  const r = await processQueue(interest, { ...base, client, fetchImpl: async () => { n += 1; if (n === 1) { const e = new Error('t'); e.name = 'TimeoutError'; throw e; } return resp(200, { id: 'ok' }); } });
  assert.equal(r.sent, 1);
  assert.equal(r.failed, 1);
  const f = client.calls.find((c) => c.fn === 'fail_investment_interest_email');
  assert.match(f.args.p_error, /timeout/);
}

// 5. Missing recipient email fails the row, never calls the provider.
{
  let called = 0;
  const client = fakeClient({ claims: { claim_investment_interest_emails: [row('x', 'ghost')] }, users: user });
  const r = await processQueue(interest, { ...base, client, fetchImpl: async () => { called += 1; return resp(200); } });
  assert.equal(called, 0);
  assert.equal(r.failed, 1);
}

// 6. Queue not migrated is skipped (optional queue only); other errors on optional queue still throw.
{
  const client = fakeClient({ claimErrors: { claim_wallet_topup_emails: { code: 'PGRST202' } } });
  assert.deepEqual(await processQueue(topup, { ...base, client, fetchImpl: async () => resp(200) }), { skipped: 'queue_not_migrated' });
  const bad = fakeClient({ claimErrors: { claim_wallet_topup_emails: { code: 'XX000', message: 'boom' } } });
  await assert.rejects(processQueue(topup, { ...base, client: bad, fetchImpl: async () => resp(200) }));
}

// 7. One queue's claim failure does not starve later queues, and is reported to the caller.
{
  const client = fakeClient({
    claimErrors: { claim_investment_interest_emails: { code: 'XX000', message: 'db down' } },
    claims: { claim_pisao_loan_emails: [row('p1')] }, users: user,
  });
  const errors = await runAllQueues(queues, { ...base, client, fetchImpl: async () => resp(200, { id: 'pm' }) });
  assert.equal(errors.length, 1);
  assert.equal(errors[0].queue, 'interest');
  assert.ok(client.calls.some((c) => c.fn === 'complete_pisao_loan_email'), 'pisao queue must still run');
}

// 8. Account validation: not-pending rows are closed without email.
{
  const av = queues.find((q) => q.name === 'account_validation');
  let called = 0;
  const client = fakeClient({ claims: { claim_account_validation_emails: [{ ...row('v1'), still_pending: false }] }, users: user });
  const r = await processQueue(av, { ...base, client, fetchImpl: async () => { called += 1; return resp(200); } });
  assert.equal(called, 0);
  assert.equal(r.skipped, 1);
}

// 9. Share purchases: the text depends on audience and event, is generic (no amounts/percentages) and links to the right place.
{
  const sp = queues.find((q) => q.name === 'share_purchase');
  const sent = [];
  const rows = [
    { ...row('s1', 'u1'), audience: 'ADMIN', event_type: 'PROOF_SUBMITTED' },
    { ...row('s2', 'u1'), audience: 'BUYER', event_type: 'PAYMENT_CONFIRMED' },
    { ...row('s3', 'u1'), audience: 'BUYER', event_type: 'EXPIRED' },
    { ...row('s4', 'u1'), audience: 'BUYER', event_type: 'REJECTED' },
    { ...row('s5', 'u1'), audience: 'BUYER', event_type: 'REVERSED' },
  ];
  const client = fakeClient({ claims: { claim_share_purchase_emails: rows }, users: user });
  const r = await processQueue(sp, { ...base, client, fetchImpl: async (url, init) => { sent.push(JSON.parse(init.body)); return resp(200, { id: 'sm' }); } });
  assert.deepEqual(r, { claimed: 5, sent: 5, skipped: 0, failed: 0 });
  assert.match(sent[0].subject, /por revisar/); assert.ok(sent[0].text.includes('https://ctgone.test/admin/acciones'));
  assert.match(sent[1].subject, /Confirmamos el pago/); assert.ok(sent[1].text.includes('/dashboard/portafolio'));
  assert.match(sent[2].subject, /Venció tu reserva/); assert.ok(sent[2].text.includes('/dashboard/invertir/acciones'));
  for (const i of [3, 4]) { assert.match(sent[i].subject, /novedades en tu participación en utilidades/); assert.ok(sent[i].text.includes('/dashboard/actividad?origen=correo&area=invest')); }
  for (const m of sent) assert.ok(!/\$|COP|\d+\s?%/.test(m.text), 'share emails never carry amounts or percentages');
  assert.ok(client.calls.some((c) => c.fn === 'complete_share_purchase_email'));
  // The idempotency key is per outbox row, so a retried send cannot duplicate the email at the provider.
  const k = []; await processQueue(sp, { ...base, client: fakeClient({ claims: { claim_share_purchase_emails: [rows[0]] }, users: user }), fetchImpl: async (u, i) => { k.push(i.headers['Idempotency-Key']); return resp(200, { id: 'x' }); } });
  assert.deepEqual(k, ['share-purchase-email-s1']);
  // Before migration 0199 is applied the queue is skipped instead of failing the whole worker.
  const notMigrated = fakeClient({ claimErrors: { claim_share_purchase_emails: { code: 'PGRST202' } } });
  assert.deepEqual(await processQueue(sp, { ...base, client: notMigrated, fetchImpl: async () => resp(200) }), { skipped: 'queue_not_migrated' });
}

// 9b. Vantage credit: generic text per audience/event; nothing about the amount, the entity or the study outcome.
{
  const vq = queues.find((q) => q.name === 'vantage_credit');
  assert.ok(vq, 'the Vantage credit queue is registered');
  const sent = [];
  const rows = [
    { ...row('v1', 'u1'), audience: 'ADMIN', event_type: 'REQUESTED' },
    { ...row('v2', 'u1'), audience: 'APPLICANT', event_type: 'REQUESTED' },
    { ...row('v3', 'u1'), audience: 'APPLICANT', event_type: 'IN_STUDY' },
    { ...row('v4', 'u1'), audience: 'APPLICANT', event_type: 'APPROVED' },
    { ...row('v5', 'u1'), audience: 'APPLICANT', event_type: 'REJECTED' },
    { ...row('v6', 'u1'), audience: 'APPLICANT', event_type: 'PROVIDER_UPDATE_1', provider_reference: 'PRIVATE-REF', disbursed_amount_cop: 1000000 },
    { ...row('v7', 'u1'), audience: 'APPLICANT', event_type: 'PROVIDER_UPDATE_5' },
    { ...row('v8', 'u1'), audience: 'APPLICANT', event_type: 'INCIDENT_OPEN_12345678-1234-1234-1234-123456789abc', evidence: 'PRIVATE-REF' },
    { ...row('v9', 'u1'), audience: 'ADMIN', event_type: 'INCIDENT_OVERDUE_12345678-1234-1234-1234-123456789abc' },
    { ...row('v10', 'u1'), audience: 'ADMIN', event_type: 'FOLLOWUP_PROVIDER_APPROVED_2' },
  ];
  const client = fakeClient({ claims: { claim_vantage_credit_emails: rows }, users: user });
  const r = await processQueue(vq, { ...base, client, fetchImpl: async (url, init) => { sent.push(JSON.parse(init.body)); return resp(200, { id: 'vm' }); } });
  assert.deepEqual(r, { claimed: 10, sent: 10, skipped: 0, failed: 0 });
  assert.match(sent[0].subject, /por revisar/); assert.ok(sent[0].text.includes('https://ctgone.test/admin/creditos'));
  assert.match(sent[1].subject, /Recibimos tu solicitud/); assert.ok(sent[1].text.includes('/dashboard/creditos') && /no es una aprobación/.test(sent[1].text));
  for (const i of [2, 3, 4, 5, 6, 7]) { assert.match(sent[i].subject, /novedades en tu solicitud de crédito/); assert.ok(sent[i].text.includes('/dashboard/creditos')); }
  // Approved and rejected read exactly the same: the outcome is only visible inside the account.
  assert.equal(sent[3].text, sent[4].text); assert.equal(sent[3].subject, sent[4].subject);
  assert.equal(sent[5].text, sent[6].text);
  assert.ok(!JSON.stringify(sent).includes('PRIVATE-REF') && !JSON.stringify(sent).includes('1000000'));
  assert.equal(sent[5].subject, sent[6].subject);
  for (const i of [8, 9]) {
    assert.match(sent[i].subject, /Seguimiento de crédito pendiente/);
    assert.ok(sent[i].text.includes('/admin/creditos'));
    assert.ok(!JSON.stringify(sent[i]).includes('12345678'));
  }
  for (const m of sent) assert.ok(!/\$|COP|\d+\s?%|aprobad|rechazad/i.test(m.text + m.subject), 'Vantage emails never carry amounts or the outcome');
  assert.ok(client.calls.some((c) => c.fn === 'complete_vantage_credit_email'));
  const k = []; await processQueue(vq, { ...base, client: fakeClient({ claims: { claim_vantage_credit_emails: [rows[0]] }, users: user }), fetchImpl: async (u, i) => { k.push(i.headers['Idempotency-Key']); return resp(200, { id: 'x' }); } });
  assert.deepEqual(k, ['vantage-credit-email-v1']);
  // Before migration 0205 is applied the queue is skipped instead of failing the whole worker.
  const notMigrated = fakeClient({ claimErrors: { claim_vantage_credit_emails: { code: 'PGRST202' } } });
  assert.deepEqual(await processQueue(vq, { ...base, client: notMigrated, fetchImpl: async () => resp(200) }), { skipped: 'queue_not_migrated' });
  // A user who opted out of notices is respected without calling the provider.
  const optOut = fakeClient({ claims: { claim_vantage_credit_emails: [rows[5]] }, users: { 'u1': { email: 'a@b.co', user_metadata: { dashboard_preferences: { emailInterestNotices: false } } } } });
  let called = 0; const o = await processQueue(vq, { ...base, client: optOut, fetchImpl: async () => { called += 1; return resp(200); } });
  assert.equal(o.skipped, 1); assert.equal(called, 0);
}

// 10. The reservation sweep never stops the email run, even if the database call fails.
{
  const ok = fakeClient();
  assert.deepEqual(await sweepShareReservations({ client: ok }), { ok: true });
  assert.ok(ok.calls.some((c) => c.fn === 'expire_stale_share_purchases_server'));
  const bad = fakeClient({ claimErrors: { expire_stale_share_purchases_server: { code: 'XX000', message: 'boom' } } });
  const logs = []; assert.deepEqual(await sweepShareReservations({ client: bad, log: (o) => logs.push(o) }), { ok: false });
  assert.ok(logs[0].error.includes('boom'));
}
// 11. The mutuo expiry sweep calls the expiry function, reports the count, and never stops the email run on failure.
{
  const ok = fakeClient();
  assert.deepEqual(await sweepExpiredPisaoLoans({ client: ok }), { ok: true });
  assert.ok(ok.calls.some((c) => c.fn === 'expire_stale_pisao_loans_server'));
  const bad = fakeClient({ claimErrors: { expire_stale_pisao_loans_server: { code: 'XX000', message: 'boom' } } });
  const logs = []; assert.deepEqual(await sweepExpiredPisaoLoans({ client: bad, log: (o) => logs.push(o) }), { ok: false });
  assert.ok(logs[0].error.includes('boom'));
}
console.log('interest email worker behavior tests passed');

// 12. Vantage retention sweep: files are removed first, rows only afterwards; a storage failure keeps the rows.
{
  const calls = [];
  const mk = ({ storageError = null, expired = [{ id: 'd1', storage_path: 'u/K/a.pdf' }] } = {}) => ({
    rpc: async (fn, args) => {
      calls.push(fn);
      if (fn === 'vantage_credit_expired_documents_server') return { data: expired, error: null };
      return { data: { documentsDeleted: args.p_document_ids.length, requestsDeleted: 1 }, error: null };
    },
    storage: { from: (b) => ({ remove: async (paths) => { calls.push(`remove:${b}:${paths.length}`); return { error: storageError }; } }) },
  });
  assert.deepEqual(await sweepExpiredVantageData({ client: mk() }), { ok: true });
  assert.deepEqual(calls, ['vantage_credit_expired_documents_server', 'remove:vantage-credit-documents:1', 'vantage_credit_purge_expired_server']);
  calls.length = 0;
  const logs = [];
  assert.deepEqual(await sweepExpiredVantageData({ client: mk({ storageError: { message: 'boom' } }), log: (o) => logs.push(o) }), { ok: false });
  assert.ok(!calls.includes('vantage_credit_purge_expired_server'), 'rows must be kept when file removal fails');
  assert.ok(!JSON.stringify(logs).includes('u/K/a.pdf'), 'logs must not carry storage paths');
  const notMigrated = { rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'x' } }) };
  assert.deepEqual(await sweepExpiredVantageData({ client: notMigrated }), { ok: true, skipped: true });
}

{
  const calls = [];
  const ok = { rpc: async (fn, args) => { calls.push([fn, args?.p_limit ?? null]); return { data: 2, error: null }; } };
  assert.deepEqual(await sweepExpiredWithdrawals({ client: ok }), { ok: true });
  assert.deepEqual(calls, [['expire_stale_withdrawals_server', null], ['expire_wallet_withdrawals_server', 200]]);
  const logs = [];
  const firstFails = { rpc: async (fn) => (fn === 'expire_stale_withdrawals_server' ? { data: null, error: { message: 'boom' } } : { data: 0, error: null }) };
  assert.deepEqual(await sweepExpiredWithdrawals({ client: firstFails, log: (o) => logs.push(o) }), { ok: false });
  assert.ok(logs.some((l) => l.fn === 'expire_wallet_withdrawals_server' && l.ok === true), 'a failure in one sweep must not skip the other');
  const notMigrated = { rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'x' } }) };
  assert.deepEqual(await sweepExpiredWithdrawals({ client: notMigrated }), { ok: true });
}

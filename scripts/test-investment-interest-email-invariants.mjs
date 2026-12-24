import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20261220230000_0174_investment_interest_email_outbox.sql');
const worker = read('scripts/send-interest-emails.mjs') + '\n' + read('scripts/lib/interest-email-core.mjs');
const need = (s, f, l) => assert.ok(s.includes(f), `${l} missing invariant: ${f}`);

need(sql, 'alter table public.investment_interest_email_outbox enable row level security;', '0174');
need(sql, 'revoke all on public.investment_interest_email_outbox from public, anon, authenticated, service_role;', '0174');
need(sql, 'event_id uuid not null unique', '0174');
need(sql, "if new.actor_kind <> 'ADMIN' or not new.visible_to_user then return new; end if;", '0174');
need(sql, 'on conflict (event_id) do nothing', '0174');
need(sql, 'for update skip locked', '0174');
need(sql, "when attempt_count >= 5 then 'FAILED'", '0174');
for (const fn of ['claim_investment_interest_emails(integer, integer)', 'complete_investment_interest_email(uuid, uuid, text)', 'fail_investment_interest_email(uuid, uuid, text, integer)']) {
  need(sql, `grant execute on function public.${fn} to service_role;`, '0174');
}
assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(sql.replace(/revoke[^;]*;/gi, '')), '0174 must not grant to browser roles');
assert.ok(!/user_note|internal_note|quoted_amount/.test(sql), '0174 outbox must not copy notes or amounts');

need(worker, 'process.exit(1)', 'worker');
assert.ok(worker.indexOf("RESEND_API_KEY and INTEREST_EMAIL_FROM") < worker.indexOf("claim_investment_interest_emails"), 'worker must fail closed before claiming');
need(worker, "'Idempotency-Key'", 'worker');
assert.ok(!/user_note|internal_note|message:/.test(worker), 'email must not include notes');
need(worker, "emailInterestNotices === false", 'worker');
assert.ok(worker.indexOf('emailInterestNotices === false') < worker.lastIndexOf('await postEmail('), 'opt-out must be checked before calling the provider');

// --- PISAO mutuo email outbox (0177) ---
const pisaoSql = read('supabase/migrations/20261221060000_0177_pisao_loan_email_outbox.sql');
need(pisaoSql, 'alter table public.pisao_loan_email_outbox enable row level security;', '0177');
need(pisaoSql, 'revoke all on public.pisao_loan_email_outbox from public, anon, authenticated, service_role;', '0177');
need(pisaoSql, 'event_id uuid not null unique', '0177');
need(pisaoSql, "if new.actor_kind <> 'ADMIN'", '0177');
need(pisaoSql, 'on conflict (event_id) do nothing', '0177');
need(pisaoSql, 'for update skip locked', '0177');
need(pisaoSql, "when attempt_count >= 5 then 'FAILED'", '0177');
for (const fn of ['claim_pisao_loan_emails(integer, integer)', 'complete_pisao_loan_email(uuid, uuid, text)', 'fail_pisao_loan_email(uuid, uuid, text, integer)']) {
  need(pisaoSql, `grant execute on function public.${fn} to service_role;`, '0177');
}
assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(pisaoSql.replace(/revoke[^;]*;/gi, '')), '0177 must not grant to browser roles');
assert.ok(!/amount|note|detail/.test(pisaoSql.replace(/--[^\n]*/g, '').replace(/'[^']*'/g, '')), '0177 outbox must not copy amounts or notes');
need(worker, "claim_pisao_loan_emails", 'worker');
console.log('investment interest email invariants passed');

// --- Scheduler ---
const wf = read('.github/workflows/interest-email-worker.yml');
need(wf, "cron: '*/5 * * * *'", 'workflow');
need(wf, 'INTEREST_EMAIL_WORKER_ENABLED', 'workflow');
need(wf, 'workflow_dispatch', 'workflow');
need(wf, 'cancel-in-progress: false', 'workflow');
assert.ok(wf.indexOf('Fail closed unless provisioned') < wf.indexOf('node scripts/send-interest-emails.mjs'), 'workflow must gate before running');
need(worker, 'INTEREST_EMAIL_TEST_TO', 'worker');
assert.ok(worker.indexOf('INTEREST_EMAIL_TEST_TO') < worker.indexOf("client.rpc(q.claim"), 'test mode must exit before claiming');
console.log('interest email scheduler invariants passed');

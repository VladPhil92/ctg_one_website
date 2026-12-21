import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20261220230000_0174_investment_interest_email_outbox.sql');
const worker = read('scripts/send-interest-emails.mjs');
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
assert.ok(worker.indexOf('emailInterestNotices === false') < worker.indexOf("fetch('https://api.resend.com"), 'opt-out must be checked before calling the provider');
console.log('investment interest email invariants passed');

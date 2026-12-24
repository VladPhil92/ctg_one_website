import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20261221030000_0175_unverified_account_followup.sql');
const route = read('src/app/api/admin/account-followup/route.ts');
const page = read('src/app/admin/usuarios/sin-documento/page.tsx');
const need = (s, f, l) => assert.ok(s.includes(f), `${l} missing invariant: ${f}`);

// Tables are never reachable from browser roles.
for (const t of ['account_validation_reminders', 'account_validation_email_outbox', 'account_closure_requests']) {
  need(sql, `alter table public.${t} enable row level security;`, '0175');
  need(sql, `revoke all on public.${t} from public, anon, authenticated, service_role;`, '0175');
}
// 0175 only prepared the email; 0189 activates it (checked below).
need(sql, "default 'HELD'", '0175');
const act = read('supabase/migrations/20261222180000_0189_account_validation_email_activation.sql');
const worker = read('scripts/lib/interest-email-core.mjs');
need(act, "interval '7 days'", '0189');
need(act, "'REMINDER_TOO_RECENT'", '0189');
need(act, 'emailInterestNotices', '0189');
need(act, 'cardinality(p_users) > 50', '0189');
need(act, 'private.assert_account_followup_actor(p_actor, true)', '0189');
need(act, "'account_validation_reminder_sent'", '0189');
need(act, 'for update skip locked', '0189');
assert.ok(!/delete\s+from|update public\.account_validation_email_outbox[^;]*'HELD'/i.test(act), '0189 must not release legacy HELD rows');
assert.ok(!/to (anon|authenticated)/.test(act), '0189 functions are service_role only');
need(worker, 'claim_account_validation_emails', 'worker');
need(worker, 'skipped:not-pending', 'worker');
need(worker, '/dashboard/kyc', 'worker');
need(route, "z.literal('remind_batch')", 'route');
need(route, '.max(50)', 'route');
// The closure record outlives the account and stores no raw email.
assert.ok(!/user_id uuid not null,\s*email_masked[\s\S]{0,40}references/.test(sql), 'closure user_id must not be a foreign key');
need(sql, 'email_masked text not null', '0175');
// Every admin function re-verifies the actor and is service_role only.
for (const fn of ['list_unverified_accounts_server', 'send_account_validation_reminder_server', 'schedule_account_closure_server',
  'cancel_account_closure_server', 'begin_account_closure_server', 'complete_account_closure_server', 'list_account_closures_server']) {
  assert.ok(new RegExp(`function public\\.${fn}\\([\\s\\S]*?perform private\\.assert_account_followup_actor`).test(sql), `${fn} must assert the actor`);
}
need(sql, 'to service_role;', '0175');
// Safe closure: reason, grace period, eligibility re-check, audit, completion only after Auth removal.
need(sql, "raise exception 'REASON_REQUIRED'", '0175');
need(sql, "raise exception 'GRACE_PERIOD_ACTIVE'", '0175');
need(sql, "raise exception 'ACCOUNT_STILL_EXISTS'", '0175');
assert.ok((sql.match(/private\.account_closure_blockers\(/g) ?? []).length >= 4, 'eligibility must be checked at listing, scheduling and finalization');
for (const a of ['account_validation_reminder_sent', 'account_closure_scheduled', 'account_closure_cancelled', 'account_closure_finalizing', 'account_closure_completed']) {
  need(sql, `'${a}'`, 'audit');
}
for (const b of ['WALLET_BALANCE', 'INVESTMENT_ACTIVITY', 'INTEREST_REQUESTS', 'KYC_ACTIVITY', 'COMMERCIAL_ACTIVITY']) need(sql, b, 'blockers');
assert.ok(!/delete\s+from/i.test(sql), '0175 must not delete data');

// Server boundary: MFA reviewer gate, same-origin, typed confirmation, completion after deletion.
need(route, 'identityRecoveryReviewer', 'route');
need(route, 'sameOrigin', 'route');
need(route, "z.literal('ELIMINAR')", 'route');
assert.ok(route.indexOf('begin_account_closure_server') < route.indexOf('deleteUser') &&
  route.indexOf('deleteUser') < route.indexOf('complete_account_closure_server'), 'finalization order');
need(page, 'identityRecoveryReviewer', 'page');
console.log('unverified account follow-up invariants passed');

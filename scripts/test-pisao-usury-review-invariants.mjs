// Invariantes de la revisión del tope de usura cuota a cuota (migración 0196, concepto jurídico punto 5.4).
// La revisión solo DETECTA: no edita cuotas, no marca pagos, no mueve dinero.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const need = (src, fragment, label) => assert.ok(src.includes(fragment), `${label} missing: ${fragment}`);
const strip = (s) => s.replace(/^\s*--.*$/gm, '');
const sql = read('supabase/migrations/20261224170000_0196_pisao_usury_installment_review.sql');
const code = strip(sql);

for (const t of ['pisao_usury_reviews', 'pisao_usury_findings']) {
  need(sql, `alter table public.${t} enable row level security;`, '0196');
  need(sql, `revoke all on public.${t} from public, anon, authenticated, service_role;`, '0196');
  need(sql, `grant select on public.${t} to service_role;`, '0196');
  need(sql, `create trigger ${t}_no_change before update or delete on public.${t}`, '0196 append-only');
}
need(sql, "raise exception 'PISAO_USURY_APPEND_ONLY'", '0196');
need(sql, 'perform public._pisao_assert_super_admin(p_actor_user_id);', '0196 manual run is SUPER_ADMIN only');
need(sql, 'power(1 + p_ceiling_bp::numeric / 10000, 1::numeric / 12)', '0196 exact decimal conversion, no float');
need(sql, 'ceiling_bp < 4258', '0196 ceilings at or above the agreed rate never report excess');
need(sql, "agreed_interest_cop <= allowed_interest_cop", '0196');
need(sql, "installments_uncovered", '0196 uncovered installments are reported, not silently passed');
need(sql, "l.status in ('ACTIVE', 'COMPLETED')", '0196 only signed and funded loans');
need(sql, "i.period_end <= v_today", '0196 only accrued periods');
need(sql, "'REDUCE_BEFORE_PAYMENT'", '0196');
need(sql, "'REFUND_OR_APPLY_TO_PRINCIPAL'", '0196');
// The certification must not depend on the review succeeding (new contracts need the certification).
need(sql, "exception when others then", '0196 review failure is contained');
need(sql, "'pisao_usury_review_failed'", '0196 failure is audited');
// Detection only: no write to loans, installments, events or the wallet ledger.
assert.ok(!/\b(update|delete from)\s+public\.pisao_loan(s|_installments|_events)\b/i.test(code), '0196 must not modify loans, installments or events');
assert.ok(!/insert\s+into\s+public\.pisao_loan(s|_installments|_events)\b/i.test(code), '0196 must not write loans, installments or events');
assert.ok(!/wallet_journal|wallet_accounts_v2|public\.wallets|balance_cents|mark_pisao_installment_paid/.test(code), '0196 must not touch the wallet or mark payments');
assert.ok(!/\b(float|double precision|real)\b/i.test(code), '0196 must not use floating point');
assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(code.replace(/revoke[^;]*;/gi, '')), '0196 must not grant to browser roles');
for (const fn of ['_pisao_usury_allowed_interest(bigint, integer)', '_pisao_run_usury_review(uuid, text)', 'run_pisao_usury_review_server(uuid)']) {
  need(sql, `revoke all on function public.${fn} from public, anon, authenticated, service_role;`, '0196');
}
need(sql, 'grant execute on function public.run_pisao_usury_review_server(uuid) to service_role;', '0196');
assert.ok(!/grant execute on function public\._pisao_run_usury_review/.test(sql), '0196 internal runner is not callable from the API');

// API: SUPER_ADMIN, same-origin, and it only calls the review function.
const route = read('src/app/api/admin/pisao-loans/usury/route.ts');
need(route, 'requireSuperAdmin()', 'usury route');
need(route, 'sameOrigin(request)', 'usury route');
need(route, "run_pisao_usury_review_server", 'usury route');
assert.ok(!/\.(update|delete|upsert|insert)\(/.test(route), 'usury route must not write tables');
assert.ok(!/mark_pisao_installment_paid|confirm_pisao_loan_payment/.test(route), 'usury route must not move loans');
need(route, "'STALE'", 'usury route flags a review older than the latest certification');
need(read('src/app/admin/inversion/mutuos/page.tsx'), '<PisaoUsuryReview />', 'admin page');

// The schema contract must cover migration 0196 or any later one.
const ver = read('src/lib/observability/schema-version.ts');
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(ver)?.[1]) >= 196, 'schema contract covers migration 0196 or later');
need(read('.github/workflows/ci.yml'), 'scripts/pisao-usury-review-db-test.sql', 'CI runs the database proof');
console.log('PISAO usury review invariants passed');

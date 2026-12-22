import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const [sql, user, admin, consent, panel, adminPanel] = await Promise.all([
  read('supabase/migrations/20261222010000_0185_accelerate_credit_application.sql'),
  read('src/app/api/accelerate/applications/route.ts'),
  read('src/app/api/admin/accelerate-applications/route.ts'),
  read('src/lib/accelerate/credit-consent.ts'),
  read('src/components/dashboard/AccelerationApplicationPanel.tsx'),
  read('src/components/admin/AccelerationApplicationsAdmin.tsx'),
]);

// Ships OFF and fail closed.
assert.match(sql, /enabled boolean not null default false/, 'Application must ship OFF.');
assert.match(sql, /budget_cents bigint not null default 0/, 'No budget by default.');
assert.match(sql, /acceleration_allowed boolean not null default false/, 'No contract allows acceleration by default.');
assert.match(sql, /not acceleration_allowed\s+or \(char_length\(btrim\(coalesce\(acceleration_agreement_note/, 'Allowing a contract needs a recorded written agreement.');
for (const t of ['ctg_accelerate_application_settings', 'ctg_accelerate_credit_applications']) {
  assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), `${t} RLS`);
}
// Money/consent boundaries.
assert.match(sql, /credit_cents = amount_cop \* 100/, 'Integer pesos <-> cents, no floats.');
assert.doesNotMatch(sql, /\b(float|double precision|real|numeric)\b/i, 'No floating point.');
assert.match(sql, /consent_sha256 text not null/, 'Consent is hashed and stored.');
assert.match(sql, /pg_advisory_xact_lock/, 'Serialised per referrer and for the budget.');
assert.match(sql, /unique \(user_id, idempotency_key\)/, 'Idempotent requests.');
assert.match(sql, /ctg_accelerate_one_open_request_per_loan/);
assert.match(sql, /ACCELERATE_BUDGET_EXCEEDED/, 'Budget cap enforced in SQL.');
assert.match(sql, /ACCELERATE_INSUFFICIENT_CREDIT/);
assert.match(sql, /ACCELERATE_CREDIT_ALREADY_COMMITTED/, 'A committed reward cannot be reversed.');
assert.match(sql, /ACCELERATE_REVERSE_INSTALLMENT_SETTLED/, 'Reversal fails closed once an affected installment is paid.');
assert.match(sql, /ACCELERATE_REVERSE_LATER_FIRST/);
assert.match(sql, /credit applications are append-only/, 'No hard delete.');
assert.match(sql, /p_amount_cop >= v_outstanding/, 'Never settles the contract in full.');
// Never touches wallets, CTGO or maturity.
assert.doesNotMatch(sql, /(?:insert into|update) public\.(?:wallets|wallet_ledger|reward_accounts|reward_ledger_entries|investment_ledger_entries|investment_orders)\b/, 'No wallet/CTGO/ledger writes.');
assert.doesNotMatch(sql, /set[^;]*(?:due_date|period_end|term_months)\s*=/i, 'Maturity and due dates are never changed.');
assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(sql.replace(/revoke[^;]*;/gi, '')), 'No browser grants.');
assert.ok(!/grant[^;]*\bdelete\b/i.test(sql), 'No delete grant.');
for (const fn of ['set_application_settings', 'allow_loan', 'decide_application', 'reverse_application']) {
  assert.match(sql, new RegExp(`ctg_accelerate_${fn}_server[\\s\\S]{0,600}_pisao_assert_super_admin`), `${fn} re-verifies SUPER_ADMIN in SQL`);
}
// Routes.
assert.match(user, /createAuthenticatedRequestContext/);
assert.match(user, /sameOrigin\(request\)/);
assert.match(user, /p_user_id: auth\.user\.id/, 'Users act only on their own credit.');
assert.match(user, /body\.accept !== true\) return json\(\{ ok: true, preview: true/, 'Explicit consent step.');
assert.ok(!/referred_user_id|decision_note/.test(user), 'No referred identities or admin notes to users.');
assert.match(admin, /requireSuperAdmin/);
assert.match(admin, /sameOrigin\(request\)/);
assert.ok(!/\.delete\(/.test(admin) && !/\.delete\(/.test(user), 'No hard delete.');
assert.match(consent, /no es dinero, no se paga en efectivo, no es CTGO/, 'Consent states it is not money or CTGO.');
assert.match(consent, /No cambia el número de cuotas ni sus fechas de vencimiento/, 'Consent states maturity is unchanged.');
assert.match(panel, /!state\.enabled\) return null/, 'Panel hidden while the feature is off.');
assert.match(adminPanel, /APAGADO/);
console.log('Accelerate credit application invariants passed.');

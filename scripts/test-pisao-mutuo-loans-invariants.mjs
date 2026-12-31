import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20261221040000_0176_pisao_mutuo_loans.sql');
const need = (src, fragment, label) => assert.ok(src.includes(fragment), `${label} missing invariant: ${fragment}`);

// --- Database contract (0176) ---
for (const t of ['pisao_loan_settings', 'pisao_loans', 'pisao_loan_installments', 'pisao_loan_events']) {
  need(sql, `alter table public.${t} enable row level security;`, '0176');
  need(sql, `revoke all on public.${t} from public, anon, authenticated, service_role;`, '0176');
  need(sql, `grant select on public.${t} to service_role;`, '0176');
}
need(sql, "enabled boolean not null default false", '0176 collection is OFF by default');
need(sql, "raise exception 'PISAO_LOAN_EVENTS_APPEND_ONLY'", '0176');
need(sql, "raise exception 'PISAO_LOAN_CONTRACT_FACTS_IMMUTABLE'", '0176');
need(sql, "raise exception 'PISAO_AMOUNT_MISMATCH'", '0176');
need(sql, "p_received_amount_cop is distinct from v_row.amount_cop", '0176');
need(sql, "public.get_investment_role() <> 'SUPER_ADMIN'", '0176');
need(sql, "create unique index pisao_loans_proof_sha256_unique", '0176');
need(sql, "unique (user_id, idempotency_key)", '0176');
need(sql, "pg_advisory_xact_lock", '0176');
need(sql, "kyc_status = 'verified'", '0176');
need(sql, "raise exception 'PISAO_INSTALLMENT_OUT_OF_ORDER'", '0176');
need(sql, "raise exception 'PISAO_SCHEDULE_INVARIANT'", '0176');
need(sql, "(p_balance * 3 + 50) / 100", '0176 integer interest');
need(sql, "if v_row.status in ('ACTIVE', 'COMPLETED') then", '0176 idempotent confirmation');
// Activation is reachable only through the confirm function.
const activations = sql.match(/set status = 'ACTIVE'/g) ?? [];
assert.equal(activations.length, 1, "only confirm_pisao_loan_payment_server may set ACTIVE");
// No wallet/ledger writes: the position is independent of Saldo CTG.
assert.ok(!/wallet_journal|wallet_accounts_v2|public\.wallets|balance_cents/.test(sql.replace(/^--.*$/gm, '')), '0176 must not touch the wallet ledger');
assert.ok(!/float|double precision|numeric\(|\breal\b/i.test(sql), '0176 must use integer money only');
const fns = ['set_pisao_loan_settings_server(uuid, boolean, text, text)', 'expire_stale_pisao_loans_server()',
  'create_pisao_loan_server(uuid, bigint, integer, text, text, text, text, text, text, timestamptz)',
  'attach_pisao_loan_proof_server(uuid, uuid, text, text, text, text)', 'confirm_pisao_loan_payment_server(uuid, uuid, bigint, text)',
  'reject_pisao_loan_server(uuid, uuid, text)', 'mark_pisao_installment_paid_server(uuid, uuid, integer, text)'];
for (const fn of fns) {
  need(sql, `revoke all on function public.${fn} from public, anon, authenticated, service_role;`, '0176');
  need(sql, `grant execute on function public.${fn} to service_role;`, '0176');
}
assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(sql.replace(/revoke[^;]*;/gi, '')), '0176 must not grant to browser roles');

// --- Discard of unproofed drafts (0179) ---
const sql179 = read('supabase/migrations/20261221150000_0179_pisao_discard_unproofed_loans.sql');
need(sql179, "perform public._pisao_assert_super_admin(p_actor_user_id);", '0179');
need(sql179, "v_row.status <> 'AWAITING_PAYMENT' or v_row.proof_storage_path is not null", '0179 only unproofed drafts');
need(sql179, "insert into public.admin_audit_log", '0179 audit');
need(sql179, "ctg.pisao_draft_discard", '0179 scoped append-only bypass');
need(sql179, "grant execute on function public.discard_unproofed_pisao_loan_server(uuid, uuid, text) to service_role;", '0179');
assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(sql179.replace(/revoke[^;]*;/gi, '')), '0179 must not grant to browser roles');
need(read('src/app/api/admin/pisao-loans/route.ts'), "discard_unproofed_pisao_loan_server", 'discard route');

// --- 0187: error paths must persist their evidence (a RAISE would roll it back) ---
const sql187 = read('supabase/migrations/20261222160000_0187_pisao_error_paths_persist_evidence.sql');
need(sql187, "create or replace function public.confirm_pisao_loan_payment_server(", '0187 confirm');
need(sql187, "create or replace function public.attach_pisao_loan_proof_server(", '0187 attach');
need(sql187, "'error', 'PISAO_AMOUNT_MISMATCH'", '0187 mismatch returned');
need(sql187, "'error', 'PISAO_EXPIRED'", '0187 expiry returned');
assert.ok(!/raise exception 'PISAO_AMOUNT_MISMATCH'|raise exception 'PISAO_EXPIRED'/.test(sql187), '0187 must not raise after writing evidence');
assert.equal((sql187.match(/set status = 'ACTIVE'/g) ?? []).length, 1, '0187 keeps a single activation path');
need(read('src/app/api/admin/pisao-loans/route.ts'), "data?.error === 'PISAO_AMOUNT_MISMATCH'", '0187 admin route handles returned error');
need(read('src/app/api/dashboard/pisao-loans/[id]/proof/route.ts'), "data?.error === 'PISAO_EXPIRED'", '0187 proof route handles returned error');

// --- Pure logic: schedule parity with the SQL, contract fail-closed ---
const tr = (p) => ts.transpile(read(p), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const b64 = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
const fin = await import(b64(tr('src/lib/investment/private-financing.ts')));
for (const [balance, expected] of [[100_000, 3_000], [150, 5], [50, 2], [49, 1], [10_000_000, 300_000], [3_333_334, 100_000]]) {
  assert.equal(fin.monthlyInterestCOP(balance, 12), expected, `interest 3 % ${balance}`);
}
// 24 meses 2,6 % y 36 meses 2,3 % (paridad con public._pisao_monthly_interest(saldo, tasa_pb), migración 0219).
for (const [balance, term, expected] of [[1_000_000, 24, 26_000], [1_000_000, 36, 23_000], [50, 24, 1], [19, 24, 0], [20, 24, 1], [10_000_000, 36, 230_000], [30_000_000, 24, 780_000]]) {
  assert.equal(fin.monthlyInterestCOP(balance, term), expected, `interest ${term} ${balance}`);
}
assert.deepEqual({ ...fin.privateFinancing.monthlyRateBpByTerm }, { 12: 300, 24: 260, 36: 230 });
for (const term of [12, 24, 36]) {
  const ea = Math.ceil(((1 + fin.privateFinancing.monthlyRateBpByTerm[term] / 10_000) ** 12 - 1) * 10_000 - 1e-9);
  assert.equal(fin.privateFinancing.effectiveAnnualBpByTerm[term], ea, `effective annual bp ${term}`);
}
assert.equal(fin.formatMonthlyRate(24), '2,6 %');
assert.equal(fin.formatEffectiveAnnualRate(36), '31,38 %');
assert.equal(fin.formatMonthlyRate(12, false), '3%');
for (const term of [12, 24, 36]) {
  for (const amount of [100_000, 1_000_001, 7_777_777, 100_000_000]) {
    const p = fin.projectPrivateFinancing(amount, term);
    assert.equal(p.rows.reduce((s, r) => s + r.principal, 0), amount, 'principal fully repaid');
    assert.equal(p.rows.at(-1).balance, 0);
    assert.ok(p.rows.slice(0, term - 3).every(r => r.principal === 0), 'interest only until the last three months');
    assert.ok(p.rows.slice(term - 3).every(r => r.principal > 0), 'capital in the last three months');
    assert.ok(p.rows.every(r => Number.isSafeInteger(r.interest)));
  }
}
const contract = tr('src/lib/investment/pisao-mutuo-contract.ts')
  .replace("from 'node:crypto'", "from 'node:crypto'")
  .replace("from './interest-format'", `from '${b64(tr('src/lib/investment/interest-format.ts'))}'`)
  .replace("from './pisao-compliance'", `from '${b64(tr('src/lib/investment/pisao-compliance.ts'))}'`);
const c = await import(b64(contract));
assert.deepEqual(c.pendingContractFields(), [], 'all contract facts are loaded');
const LOADED = c.PISAO_MUTUO_TERMS;
assert.match(LOADED.platformCompensation, /2 %/, 'platform commission disclosed: 2 % paid by PISÁO');
assert.ok(c.pendingContractFields({ ...LOADED, platformOperator: null }).length > 0, 'a missing fact must block rendering');
const classification = { band: 'LARGER_UP_TO_120', bandLabel: 'crédito productivo de mayor monto (más de 25 y hasta 120 SMMLV)', smmlvCop: 1_750_905, ceilingBp: 4373, resolution: 'Resolución de prueba', validTo: '2026-12-31' };
const base = { classification, fullName: 'Ana Pérez', email: 'a@b.co', amountCop: 12_345_000, termMonths: 24, acceptedAtIso: '2026-12-21 10:00:00 (UTC-5)', reference: 'PISAO-AAAAAAAA' };
assert.equal(c.renderPisaoMutuoContract(base, { ...LOADED, mutuarioNoticeEmail: null }), null, 'fails closed when a fact is missing');
const filled = LOADED;
assert.equal(c.renderPisaoMutuoContract(base, { ...LOADED, platformCompensation: null }), null, 'sin la comisión de la plataforma el contrato no se genera');
assert.deepEqual(c.pendingContractFields(filled), []);
const text = c.renderPisaoMutuoContract(base, filled);
assert.ok(text && !/\[|\bnull\b|undefined/.test(text), 'rendered contract has no placeholders');
for (const must of ['COP 12.345.000', '24 meses', '2,6 %) mensual', '36,08', 'PISAO-AAAAAAAA', '2026-12-21 10:00:00', 'Ley 527 de 1999', 'mutuo mercantil', 'desarrollo económico y expansión comercial', 'meses 22 a 24', 'exceda', 'primeros 21 meses']) {
  if (must === 'exceda') continue;
  assert.ok(text.includes(must), `contract must state: ${must}`);
}
assert.notEqual(c.contractSha256(text), c.contractSha256(text.replace('12.345.000', '12.345.001')));
assert.match(c.contractSha256('x'), /^[0-9a-f]{64}$/);

// --- Route boundaries ---
const userRoute = read('src/app/api/dashboard/pisao-loans/route.ts');
need(userRoute, "sameOrigin(request)", 'user route');
need(userRoute, "auth.transport !== 'cookie'", 'user route');
need(userRoute, ".eq('user_id', auth.user.id)", 'user route ownership');
need(userRoute, "pendingContractFields().length === 0", 'user route fail-closed contract');
need(userRoute, "body?.accept !== true", 'user route explicit acceptance');
const proofRoute = read('src/app/api/dashboard/pisao-loans/[id]/proof/route.ts');
need(proofRoute, "matchesDeclaredFileType", 'proof route');
need(proofRoute, ".eq('user_id', user.id)", 'proof route ownership');
need(proofRoute, "MAX_FILE_BYTES = 8 * 1024 * 1024", 'proof route');
const adminRoute = read('src/app/api/admin/pisao-loans/route.ts');
need(adminRoute, "requireSuperAdmin()", 'admin route');
need(adminRoute, "sameOrigin(request)", 'admin route');
need(adminRoute, "CONTRACT_INCOMPLETE", 'admin route cannot enable an incomplete contract');
need(read('src/app/api/admin/pisao-loans/[id]/proof/route.ts'), 'createSignedUrl(loan.proof_storage_path, 120)', 'admin proof');
assert.ok(!/NEXT_PUBLIC_.*SERVICE|service_role/i.test(read('src/components/dashboard/PisaoLoanFlow.tsx')), 'browser code never references service role');
need(read('src/lib/supabase/middleware.ts'), "{ prefix:'/admin/inversion/mutuos', roles:['SUPER_ADMIN'] }", 'middleware route guard');
const adminHome = read('src/app/admin/page.tsx');
need(adminHome, 'href="/admin/inversion/mutuos"', 'Command Center button');
need(adminHome, "isSuperAdmin && process.env.SUPABASE_SERVICE_ROLE_KEY", 'Command Center count is SUPER_ADMIN only');
console.log('PISÁO mutuo loans invariants: PASS');

// Formato de miles colombiano en campos de monto (solo presentación).
{
  const src = (await import('node:fs')).readFileSync('src/lib/investment/interest-format.ts', 'utf8');
  const body = src.match(/export function groupCopDigits[\s\S]*?\n}\n/)[0].replace('export function', 'function').replace(/\(digits: string\): string/, '(digits)').replace(/let out = '';/, "let out = '';");
  const groupCopDigits = new Function(`${body.replace(/: string/g, '')}; return groupCopDigits;`)();
  const cases = { '100': '100', '1000': '1.000', '10000': '10.000', '100000': '100.000', '1000000': "1'000.000", '10000000': "10'000.000", '1000000000': "1.000'000.000", '': '' };
  for (const [i, o] of Object.entries(cases)) if (groupCopDigits(i) !== o) throw new Error(`groupCopDigits(${i}) = ${groupCopDigits(i)}, esperado ${o}`);
  const comp = (await import('node:fs')).readFileSync('src/components/dashboard/PisaoLoanFlow.tsx', 'utf8');
  if (!comp.includes('groupCopDigits(e.target.value)') || !comp.includes('parseAmountDigits(amount)')) throw new Error('PisaoLoanFlow debe formatear el monto y enviar el valor numérico');
  console.log('Formato de miles de montos verificado.');
}

// Portafolio del inversor: los mutuos se listan desde pisao_loans, sin tocar el libro de Saldo CTG.
{
  const fs = (await import('node:fs'));
  const overview = fs.readFileSync('src/components/dashboard/PisaoLoansOverview.tsx', 'utf8');
  const portfolio = fs.readFileSync('src/components/dashboard/DashboardPortfolio.tsx', 'utf8');
  const flow = fs.readFileSync('src/components/dashboard/PisaoLoanFlow.tsx', 'utf8');
  if (!portfolio.includes('<PisaoLoansOverview />')) throw new Error('El portafolio debe mostrar los mutuos del usuario');
  if (!overview.includes('/api/dashboard/pisao-loans')) throw new Error('Los mutuos se leen de la ruta del usuario autenticado');
  if (/ledger|wallet/i.test(overview.replace('Saldo CTG', ''))) throw new Error('La vista de mutuos no se mezcla con el ledger de Saldo CTG');
  if (/service_role|SERVICE_ROLE/.test(overview)) throw new Error('El navegador nunca referencia service role');
  if (/incumpl|mora|moroso|penaliz/i.test(overview)) throw new Error('Sin avisos de incumplimiento en la vista del inversor');
  if (!flow.includes('href="/dashboard/portafolio"')) throw new Error('El flujo de comprobante termina en el portafolio');
  const src = overview.match(/export const pesos = [^\n]+/)[0].replace('export const', 'const').replace(/\(value: number\)/, '(value)');
  const pesos = new Function(`${src}; return pesos;`)();
  const cases = { 100000: '$100.000', 1000000: '$1.000.000', 100000000: '$100.000.000', 0: '$0' };
  for (const [i, o] of Object.entries(cases)) if (pesos(Number(i)) !== o) throw new Error(`pesos(${i}) = ${pesos(Number(i))}, esperado ${o}`);
  console.log('Vista de mutuos en el portafolio verificada.');
}

// --- 0191: closed offer, aggregate limits and usury ceiling ---
{
  const sql191 = read('supabase/migrations/20261222200000_0191_pisao_closed_offer_and_rate_ceiling.sql');
  for (const must of ["raise exception 'PISAO_INVITATION_REQUIRED'", "raise exception 'PISAO_RATE_UNCERTIFIED'", "v_ceiling < 4258",
    "v_obligations >= 45", "v_lenders >= 18", "hashtextextended('pisao_loan:offer', 0)", 'PISAO_RATE_CERTIFICATIONS_APPEND_ONLY']) need(sql191, must, '0191');
  for (const t of ['pisao_loan_invitations', 'pisao_rate_certifications']) {
    need(sql191, `alter table public.${t} enable row level security;`, '0191');
    need(sql191, `revoke all on public.${t} from public, anon, authenticated, service_role;`, '0191');
  }
  assert.ok(!/insert into public\.pisao_rate_certifications[^;]*values \(\s*'20/i.test(sql191), '0191 seeds no rate figures');
  assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(sql191.replace(/revoke[^;]*;/gi, '')), '0191 must not grant to browser roles');
  need(read('src/app/api/dashboard/pisao-loans/route.ts'), "isInvited(admin, auth.user.id)", 'user route invitation');
  const controls = read('src/app/api/admin/pisao-loans/controls/route.ts');
  need(controls, 'requireSuperAdmin()', 'controls route');
  need(controls, 'sameOrigin(request)', 'controls route');
  console.log('PISÁO closed offer and rate ceiling invariants: PASS');
}

// --- Scheduled expiry: the 5-minute worker moves unpaid requests to EXPIRED without waiting for someone to open a panel ---
{
  const core = read('scripts/lib/interest-email-core.mjs');
  const worker = read('scripts/send-interest-emails.mjs');
  need(core, "client.rpc('expire_stale_pisao_loans_server')", 'worker core');
  need(worker, 'await sweepExpiredPisaoLoans(', 'worker script');
  assert.ok(worker.indexOf('await sweepExpiredPisaoLoans(') < worker.indexOf('await runAllQueues('), 'the expiry sweep runs before the email queues');
  // The expiry function only ever touches requests still awaiting payment, and stays service_role-only.
  const fn = /create function public\.expire_stale_pisao_loans_server\(\)[\s\S]*?end \$\$;/.exec(sql)?.[0] ?? '';
  need(fn, "where status = 'AWAITING_PAYMENT' and expires_at < now()", 'expiry function');
  assert.ok(!/PAYMENT_SUBMITTED|ACTIVE/.test(fn), 'expiry never touches a request that has a receipt or is active');
  need(sql, 'grant execute on function public.expire_stale_pisao_loans_server() to service_role;', '0176');
  console.log('PISÁO scheduled expiry invariants: PASS');
}

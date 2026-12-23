import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');
const dir = 'supabase/migrations';
const file = readdirSync(dir).find((f) => f.endsWith('_0190_pqr_channel_and_dual_approval.sql'));
assert.ok(file, '0190 migration missing');
const sql = read(`${dir}/${file}`);
const has = (src, frag, label) => assert.ok(src.includes(frag), `missing: ${label ?? frag}`);

// Schema version identity
const sv = read('src/lib/observability/schema-version.ts');
// Later migrations move the expected version forward; it must never fall behind this one.
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d{4})'/.exec(sv)?.[1]) >= 190, 'schema-version must include 0190');

// --- PQR ---
has(sql, 'create table public.pqr_cases', 'pqr_cases');
has(sql, 'enable row level security', 'RLS');
assert.ok(!/grant\s+[^;]*\bto\b[^;]*\b(anon|authenticated)\b/i.test(sql), 'nothing may be granted to anon/authenticated');
has(sql, 'PQR_EVENTS_APPEND_ONLY', 'events append-only');
has(sql, 'PQR_CASE_NOT_DELETABLE', 'cases not deletable');
has(sql, 'PQR_RATE_LIMIT', 'rate limit');
has(sql, 'access_code_hash ~ \'^[0-9a-f]{64}$\'', 'access code stored hashed only');
has(sql, 'data_treatment_accepted boolean not null check (data_treatment_accepted)', 'consent required');
has(sql, "'DATOS_PERSONALES'", 'habeas data area');
has(sql, 'update_pqr_case_server', 'admin handling function');
has(sql, "investment_role = 'SUPER_ADMIN'", 'SUPER_ADMIN gate on PQR handling');

const create = read('src/app/api/pqr/route.ts');
has(create, 'sameOrigin(request)', 'PQR create origin check');
has(create, 'sha256Hex(accessCode)', 'hash before storing');
assert.ok(!/accessCode[^\n]*(insert|from\()/.test(create), 'access code must not be stored raw');
const lookup = read('src/app/api/pqr/consulta/route.ts');
has(lookup, 'sha256Hex(parsed.data.accessCode)', 'lookup hashes code');
has(lookup, '404', 'lookup 404 path');
const adminPqr = read('src/app/api/admin/pqr/route.ts');
has(adminPqr, 'requireSuperAdmin()', 'admin PQR guarded');
const form = read('src/app/pqr/PqrForm.tsx');
assert.ok(!/service_role|SUPABASE_SERVICE_ROLE_KEY/.test(form), 'form must not touch service role');
has(read('src/lib/supabase/middleware.ts'), "prefix:'/admin/pqr'", 'middleware guard /admin/pqr');
has(read('src/components/Footer.tsx'), 'href="/pqr"', 'footer link to PQR');

// --- Dual approval ---
has(sql, 'enabled boolean not null default false', 'gate default OFF');
has(sql, "insert into public.admin_dual_approval_gate (singleton, enabled) values (true, false)", 'gate seeded OFF');
assert.ok(!/update\s+public\.admin_dual_approval_gate\s+set\s+enabled\s*=\s*true/i.test(sql.replace(/set enabled = p_enabled/g, '')), 'migration must never turn the gate on');
has(sql, 'decided_by <> requested_by', 'approver differs from requester (DB constraint)');
has(sql, 'APPROVAL_SELF_FORBIDDEN', 'self approval refused');
has(sql, 'APPROVAL_NEEDS_SECOND_APPROVER', 'cannot enable without a second approver');
has(sql, 'APPROVAL_NOT_DELETABLE', 'approvals not deletable');
has(sql, "status = 'APPROVED' and expires_at > now()", 'consume only approved, unexpired');
has(sql, 'payload = coalesce(p_payload', 'consume binds payload');
has(sql, 'requested_by = p_actor_user_id', 'consume binds requester');

const lib = read('src/lib/admin/dual-approval.ts');
has(lib, 'APPROVAL_GATE_UNAVAILABLE', 'fail-closed on unreadable gate');
has(lib, 'if (!gate.enabled) return null', 'gate off is a no-op');
const pisao = read('src/app/api/admin/pisao-loans/route.ts');
for (const a of ['PISAO_CONFIRM_PAYMENT', 'PISAO_PAY_INSTALLMENT', 'PISAO_SETTINGS']) has(pisao, a, `route enforces ${a}`);
assert.ok(pisao.indexOf('enforceDualApproval(') < pisao.indexOf("rpc('confirm_pisao_loan_payment_server'"), 'approval is checked before any write');
const approvals = read('src/app/api/admin/approvals/route.ts');
has(approvals, 'requireApprover()', 'approvals API guarded');
has(approvals, 'sameOrigin(request)', 'approvals API origin check');

// Never downgrade the schema expectation below 0190 and keep the SQL non-empty of obvious mistakes.
assert.ok(!/\bfloat\b|\bdouble precision\b/i.test(sql), 'no floating point');
console.log('PQR channel and dual-approval invariants: OK');

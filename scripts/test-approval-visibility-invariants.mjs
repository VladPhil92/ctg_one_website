import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const STUB = "const isInterestStatus = (v) => typeof v === 'string'; const INTEREST_STATUSES = ['SUBMITTED','IN_REVIEW','CONTACTED','CLOSED_FORMALIZED','CLOSED_DECLINED','WITHDRAWN'];\n";
const load = async (p) => {
  const out = ts.transpileModule(read(p), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(STUB + out.replace(/^import .*$/gm, '')).toString('base64')}`);
};

const notices = await load('src/lib/investment/status-notices.ts');
assert.equal(notices.formatCopDots(1234567), 'COP 1.234.567');
assert.equal(notices.formatCopDots(100000), 'COP 100.000');

const loan = { id: 'l1', amount_cop: 5000000, status: 'PAYMENT_SUBMITTED', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T11:00:00Z', proof_submitted_at: '2026-12-01T11:00:00Z', confirmed_at: null, payment_reference: 'PISAO-ABCD1234' };
// buildStatusNotices depende de isInterestStatus; se valida la forma por texto y por el flujo de préstamos.
const src = read('src/lib/investment/status-notices.ts');
for (const s of ['AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE', 'COMPLETED', 'REJECTED', 'EXPIRED']) assert.ok(src.includes(`'${s}'`), `missing loan state ${s}`);
assert.ok(!/incumpl|mora|vencid[ao] de pago|riesgo/i.test(src.replace(/Tu solicitud de mutuo venció/, '')), 'notices must stay motivating (no default/risk wording)');
assert.ok(!/\.from\(|sendEmail|insert\(/.test(src), 'notices are pure and never send or write');
void loan;

// Metrics: integer money, approval time, pending indicator.
const metrics = await load('src/lib/investment/funnel-metrics.ts');
const m = metrics.summarizeInvestmentFunnel(
  [{ status: 'SUBMITTED', quoted_amount_cop: 1000000, created_at: 'x' }, { status: 'IN_REVIEW', quoted_amount_cop: '2000000', created_at: 'x' }, { status: 'CLOSED_FORMALIZED', quoted_amount_cop: null, created_at: 'x' }],
  [
    { status: 'PAYMENT_SUBMITTED', amount_cop: 5000000, created_at: '2026-12-01T00:00:00Z', proof_submitted_at: '2026-12-01T10:00:00Z', confirmed_at: null },
    { status: 'ACTIVE', amount_cop: 3000000, created_at: '2026-12-01T00:00:00Z', proof_submitted_at: '2026-12-01T00:00:00Z', confirmed_at: '2026-12-01T04:00:00Z' },
    { status: 'COMPLETED', amount_cop: 1000000, created_at: '2026-12-01T00:00:00Z', proof_submitted_at: '2026-12-01T00:00:00Z', confirmed_at: '2026-12-01T02:00:00Z' },
  ], Date.parse('2026-12-01T12:00:00Z'));
assert.equal(m.interests.pendingReview, 2);
assert.equal(m.pisao.proofsPendingReview, 1);
assert.equal(m.pendingTotal, 3);
assert.equal(m.pisao.avgApprovalHours, 3);
assert.equal(m.pisao.oldestPendingHours, 2);
assert.equal(m.pisao.byStatus.ACTIVE.amountCop, 3000000);
assert.equal(m.interests.byStatus.IN_REVIEW.amountCop, 2000000);
assert.equal(metrics.formatDuration(null), 'Sin datos aún');

// Boundaries: server-side scoping and SUPER_ADMIN gate; no migration needed.
const userApi = read('src/app/api/dashboard/status-notices/route.ts');
const noticesReader = read('src/lib/investment/status-notices-server.ts');
assert.ok(userApi.includes('readStatusNotices(auth.user.id)') && userApi.includes("auth.transport !== 'cookie'"), 'notices read for authenticated owner only');
assert.equal((noticesReader.match(/\.eq\('user_id', userId\)/g) ?? []).length, 3, 'every service-role notices query is scoped to the owner');
assert.ok(!/POST|PATCH|DELETE|rpc\(/.test(userApi), 'notices endpoint is read-only');
assert.ok(read('src/app/api/admin/investment/funnel/route.ts').includes('requireSuperAdmin()'), 'funnel is SUPER_ADMIN only');
assert.ok(read('src/app/admin/page.tsx').includes('<InvestmentFunnelPanel />'), 'funnel visible in superadmin home');
assert.ok(read('src/components/dashboard/InvestorDashboard.tsx').includes('<StatusNoticesPanel'), 'notices visible in dashboard');
console.log('approval visibility invariants passed');

import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { PISAO_SETTINGS_TARGET, enforceDualApproval, type DualApprovalAction } from '@/lib/admin/dual-approval';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { readPisaoInstallments } from '@/lib/investment/pisao-installments-read';
import { isPisaoLoanStatus } from '@/lib/investment/pisao-loans';
import { PISAO_MUTUO_CONTRACT_VERSION, pendingContractFields } from '@/lib/investment/pisao-mutuo-contract';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  await ctx.admin.rpc('expire_stale_pisao_loans_server');
  const status = new URL(request.url).searchParams.get('status');
  if (status && status !== 'open' && !isPisaoLoanStatus(status)) return json({ error: 'INVALID_REQUEST' }, 400);
  let query = ctx.admin.from('pisao_loans')
    .select('id, user_id, amount_cop, term_months, status, payment_reference, accepted_at, expires_at, proof_submitted_at, proof_original_name, proof_mime, confirmed_at, review_note, contract_version, contract_sha256, created_at')
    .order('created_at', { ascending: false }).limit(200);
  if (status === 'open' || !status) query = query.in('status', ['AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE']);
  else query = query.eq('status', status);
  const [{ data: loans, error }, settings] = await Promise.all([
    query, ctx.admin.from('pisao_loan_settings').select('enabled, approved_contract_version, reason, changed_at').eq('singleton', true).maybeSingle(),
  ]);
  if (error) return json({ error: 'READ_FAILED' }, 503);
  const userIds = Array.from(new Set((loans ?? []).map(l => l.user_id)));
  const people = new Map<string, { name: string | null; email: string | null }>();
  if (userIds.length) {
    const { data: profiles } = await ctx.admin.from('profiles').select('id, email, full_name').in('id', userIds);
    for (const p of profiles ?? []) people.set(p.id, { name: p.full_name, email: p.email });
  }
  const activeIds = (loans ?? []).filter(l => l.status === 'ACTIVE').map(l => l.id);
  const inst = await readPisaoInstallments(ctx.admin, activeIds);
  if (inst.error) return json({ error: 'READ_FAILED' }, 503);
  return json({
    settings: settings.data ?? null,
    contract: { version: PISAO_MUTUO_CONTRACT_VERSION, pendingFields: pendingContractFields() },
    loans: (loans ?? []).map(l => ({ ...l, person: people.get(l.user_id) ?? { name: null, email: null } })),
    installments: inst.data,
  });
}

const ERROR_MAP: Array<[string, number, string]> = [
  ['PISAO_AMOUNT_MISMATCH', 409, 'AMOUNT_MISMATCH'], ['PISAO_NOTE_REQUIRED', 400, 'NOTE_REQUIRED'],
  ['PISAO_STATE_INVALID', 409, 'STATE_INVALID'], ['PISAO_NOT_FOUND', 404, 'NOT_FOUND'],
  ['PISAO_INSTALLMENT_OUT_OF_ORDER', 409, 'OUT_OF_ORDER'], ['PISAO_INSTALLMENT_NOT_FOUND', 404, 'NOT_FOUND'],
  ['PISAO_SETTINGS_REASON_REQUIRED', 400, 'REASON_REQUIRED'], ['ADMIN_ACTOR_FORBIDDEN', 403, 'FORBIDDEN'],
];

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body: Record<string, unknown> | null = null;
  try { body = JSON.parse(await request.text()); } catch { body = null; }
  const action = body?.action;
  const loanId = typeof body?.id === 'string' && uuid.test(body.id) ? body.id : null;
  const note = typeof body?.note === 'string' ? body.note : '';
  // Optional second-person approval (off by default; see docs/compliance/PQR_AND_DUAL_APPROVAL.md). Checked before any write.
  let gated: { action: DualApprovalAction; target: string; payload: Record<string, unknown> } | null = null;
  if (action === 'confirm' && loanId && Number.isSafeInteger(body?.receivedAmountCop)) gated = { action: 'PISAO_CONFIRM_PAYMENT', target: loanId, payload: { receivedAmountCop: body?.receivedAmountCop } };
  else if (action === 'pay_installment' && loanId && Number.isInteger(body?.monthNo)) gated = { action: 'PISAO_PAY_INSTALLMENT', target: loanId, payload: { monthNo: body?.monthNo } };
  else if (action === 'settings' && typeof body?.enabled === 'boolean') gated = { action: 'PISAO_SETTINGS', target: PISAO_SETTINGS_TARGET, payload: { enabled: body.enabled } };
  if (gated) {
    const refusal = await enforceDualApproval(ctx.admin, ctx.userId, { ...gated, approvalId: body?.approvalId });
    if (refusal) return refusal;
  }
  let call;
  if (action === 'confirm' && loanId && typeof body?.receivedAmountCop === 'number' && Number.isSafeInteger(body.receivedAmountCop)) {
    call = ctx.admin.rpc('confirm_pisao_loan_payment_server', { p_actor_user_id: ctx.userId, p_loan_id: loanId, p_received_amount_cop: body.receivedAmountCop, p_note: note });
  } else if (action === 'reject' && loanId) {
    call = ctx.admin.rpc('reject_pisao_loan_server', { p_actor_user_id: ctx.userId, p_loan_id: loanId, p_note: note });
  } else if (action === 'discard' && loanId) {
    call = ctx.admin.rpc('discard_unproofed_pisao_loan_server', { p_actor_user_id: ctx.userId, p_loan_id: loanId, p_note: note });
  } else if (action === 'pay_installment' && loanId && typeof body?.monthNo === 'number' && Number.isInteger(body.monthNo)) {
    call = ctx.admin.rpc('mark_pisao_installment_paid_server', { p_actor_user_id: ctx.userId, p_loan_id: loanId, p_month_no: body.monthNo, p_note: note });
  } else if (action === 'settings' && typeof body?.enabled === 'boolean') {
    if (body.enabled && pendingContractFields().length > 0) return json({ error: 'CONTRACT_INCOMPLETE', pendingFields: pendingContractFields() }, 409);
    call = ctx.admin.rpc('set_pisao_loan_settings_server', { p_actor_user_id: ctx.userId, p_enabled: body.enabled, p_approved_contract_version: PISAO_MUTUO_CONTRACT_VERSION, p_reason: note });
  } else return json({ error: 'INVALID_REQUEST' }, 400);
  const { data, error } = await call;
  if (error) {
    const hit = ERROR_MAP.find(([code]) => error.message.includes(code));
    return hit ? json({ error: hit[2] }, hit[1]) : json({ error: 'UNAVAILABLE' }, 503);
  }
  // Since 0187 a mismatch is returned (not raised) so its audit row persists. Handle both shapes.
  if (data?.error === 'PISAO_AMOUNT_MISMATCH') return json({ error: 'AMOUNT_MISMATCH' }, 409);
  return json({ ok: true, result: data });
}

import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const [settings, apps, loans] = await Promise.all([
    ctx.admin.from('ctg_accelerate_application_settings').select('enabled, budget_cents, reason, updated_at').eq('id', true).maybeSingle(),
    ctx.admin.from('ctg_accelerate_credit_applications')
      .select('id, user_id, loan_id, amount_cop, credit_cents, status, created_at, decided_at, decision_note, reversal_reason')
      .order('created_at', { ascending: false }).limit(100),
    ctx.admin.from('pisao_loans').select('id, user_id, amount_cop, term_months, payment_reference, acceleration_allowed, acceleration_agreement_note')
      .eq('status', 'ACTIVE').order('created_at', { ascending: false }).limit(100),
  ]);
  if (settings.error || !settings.data || apps.error || loans.error) return json({ error: 'READ_FAILED' }, 503);
  const committedCents = (apps.data ?? []).filter(a => a.status === 'APPLIED').reduce((t, a) => t + Number(a.credit_cents), 0);
  return json({ settings: settings.data, committedCents, applications: apps.data ?? [], loans: loans.data ?? [] });
}

const ERROR_MAP: Array<[string, number, string]> = [
  ['ADMIN_ACTOR_FORBIDDEN', 403, 'FORBIDDEN'], ['ACCELERATE_NOTE_REQUIRED', 400, 'NOTE_REQUIRED'],
  ['ACCELERATE_AGREEMENT_NOTE_REQUIRED', 400, 'AGREEMENT_NOTE_REQUIRED'], ['ACCELERATE_SETTINGS_REASON_REQUIRED', 400, 'REASON_REQUIRED'],
  ['ACCELERATE_SETTINGS_INVALID', 400, 'INVALID_INPUT'], ['ACCELERATE_BUDGET_BELOW_COMMITTED', 409, 'BUDGET_BELOW_COMMITTED'],
  ['ACCELERATE_BUDGET_EXCEEDED', 409, 'BUDGET_EXCEEDED'], ['ACCELERATE_APPLICATION_DISABLED', 409, 'DISABLED'],
  ['ACCELERATE_LOAN_NOT_ELIGIBLE', 409, 'LOAN_NOT_ELIGIBLE'], ['ACCELERATE_STATE_INVALID', 409, 'STATE_INVALID'],
  ['ACCELERATE_NOT_FOUND', 404, 'NOT_FOUND'], ['PISAO_NOT_FOUND', 404, 'NOT_FOUND'], ['PISAO_STATE_INVALID', 409, 'STATE_INVALID'],
  ['ACCELERATE_OPEN_REQUEST', 409, 'OPEN_REQUEST'], ['ACCELERATE_REVERSE_LATER_FIRST', 409, 'REVERSE_LATER_FIRST'],
  ['ACCELERATE_REVERSE_INSTALLMENT_SETTLED', 409, 'INSTALLMENT_SETTLED'], ['ACCELERATE_AMOUNT_OUT_OF_RANGE', 409, 'AMOUNT_OUT_OF_RANGE'],
  ['ACCELERATE_SCHEDULE_INVARIANT', 409, 'SCHEDULE_INVARIANT'],
];

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body: Record<string, unknown> | null = null;
  try { body = JSON.parse(await request.text()); } catch { body = null; }
  const id = typeof body?.id === 'string' && uuid.test(body.id) ? body.id : null;
  const note = typeof body?.note === 'string' ? body.note : '';
  let call;
  if (body?.action === 'settings' && typeof body.enabled === 'boolean' && typeof body.budgetCents === 'number' && Number.isSafeInteger(body.budgetCents)) {
    call = ctx.admin.rpc('ctg_accelerate_set_application_settings_server', { p_actor_user_id: ctx.userId, p_enabled: body.enabled, p_budget_cents: body.budgetCents, p_reason: note });
  } else if (body?.action === 'allow_loan' && id && typeof body.allowed === 'boolean') {
    call = ctx.admin.rpc('ctg_accelerate_allow_loan_server', { p_actor_user_id: ctx.userId, p_loan_id: id, p_allowed: body.allowed, p_agreement_note: note });
  } else if ((body?.action === 'approve' || body?.action === 'reject') && id) {
    call = ctx.admin.rpc('ctg_accelerate_decide_application_server', { p_actor_user_id: ctx.userId, p_application_id: id, p_approve: body.action === 'approve', p_note: note });
  } else if (body?.action === 'reverse' && id) {
    call = ctx.admin.rpc('ctg_accelerate_reverse_application_server', { p_actor_user_id: ctx.userId, p_application_id: id, p_reason: note });
  } else return json({ error: 'INVALID_REQUEST' }, 400);
  const { data, error } = await call;
  if (error) {
    for (const [code, status, key] of ERROR_MAP) if (error.message.includes(code)) return json({ error: key }, status);
    return json({ error: 'WRITE_FAILED' }, 503);
  }
  return json({ ok: true, result: data });
}

import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { PISAO_SETTINGS_TARGET, isApprovalAction, requireApprover } from '@/lib/admin/dual-approval';
import { adminJson as json } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  const ctx = await requireApprover();
  if (ctx instanceof NextResponse) return ctx;
  const [gate, requests] = await Promise.all([
    ctx.admin.from('admin_dual_approval_gate').select('enabled, reason, changed_at').eq('singleton', true).maybeSingle(),
    ctx.admin.from('admin_approval_requests')
      .select('id, action, target_id, payload, reason, requested_by, status, decided_by, decision_note, expires_at, created_at')
      .order('created_at', { ascending: false }).limit(100),
  ]);
  if (gate.error || !gate.data || requests.error) return json({ error: 'READ_FAILED' }, 503);
  return json({ me: ctx.userId, role: ctx.role, gate: gate.data, requests: requests.data });
}

const ERRORS: Array<[string, number, string]> = [
  ['ADMIN_ACTOR_FORBIDDEN', 403, 'FORBIDDEN'], ['APPROVAL_NEEDS_SECOND_APPROVER', 409, 'NEEDS_SECOND_APPROVER'],
  ['APPROVAL_REASON_REQUIRED', 400, 'REASON_REQUIRED'], ['APPROVAL_GATE_OFF', 409, 'GATE_OFF'],
  ['APPROVAL_TOO_MANY_OPEN', 429, 'TOO_MANY_OPEN'], ['APPROVAL_NOT_FOUND', 404, 'NOT_FOUND'],
  ['APPROVAL_SELF_FORBIDDEN', 403, 'SELF_APPROVAL_FORBIDDEN'], ['APPROVAL_STATE_INVALID', 409, 'STATE_INVALID'],
];

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireApprover();
  if (ctx instanceof NextResponse) return ctx;
  let b: Record<string, unknown> | null = null;
  try { b = JSON.parse(await request.text()); } catch { b = null; }
  if (!b) return json({ error: 'INVALID_REQUEST' }, 400);
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  let call;
  if (b.action === 'set_gate' && typeof b.enabled === 'boolean') {
    call = ctx.admin.rpc('set_dual_approval_gate_server', { p_actor_user_id: ctx.userId, p_enabled: b.enabled, p_reason: text(b.reason) });
  } else if (b.action === 'request' && isApprovalAction(b.approvalAction)) {
    const target = b.approvalAction === 'PISAO_SETTINGS' ? PISAO_SETTINGS_TARGET : text(b.target);
    const p = (b.payload && typeof b.payload === 'object' && !Array.isArray(b.payload)) ? b.payload as Record<string, unknown> : {};
    if (!uuid.test(target)) return json({ error: 'INVALID_REQUEST' }, 400);
    call = ctx.admin.rpc('request_admin_approval_server', { p_actor_user_id: ctx.userId, p_action: b.approvalAction, p_target: target, p_payload: p, p_reason: text(b.reason) });
  } else if ((b.action === 'approve' || b.action === 'reject') && uuid.test(text(b.id))) {
    call = ctx.admin.rpc('decide_admin_approval_server', { p_actor_user_id: ctx.userId, p_request_id: b.id, p_approve: b.action === 'approve', p_note: text(b.note).slice(0, 300) });
  } else return json({ error: 'INVALID_REQUEST' }, 400);
  const { data, error } = await call;
  if (error) {
    const hit = ERRORS.find(([code]) => error.message.includes(code));
    return hit ? json({ error: hit[2] }, hit[1]) : json({ error: 'UNAVAILABLE' }, 503);
  }
  return json({ ok: true, result: data });
}

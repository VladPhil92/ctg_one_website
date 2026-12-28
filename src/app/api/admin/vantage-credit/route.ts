import { NextResponse } from 'next/server';

import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const cols = 'id, user_id, full_name, profile_kind, entity, appointed_by_contest, has_other_credits, requested_amount_cop, contact_phone, status, study_reference, decision_note, created_at, decided_at';
  const [settings, open, closed] = await Promise.all([
    ctx.admin.from('vantage_credit_settings').select('enabled, reason, updated_at').eq('id', true).maybeSingle(),
    // Open requests are always listed (never pushed out by closed ones); closed ones are the most recent 100.
    ctx.admin.from('vantage_credit_requests').select(cols).in('status', ['REQUESTED', 'IN_STUDY']).order('created_at', { ascending: true }).limit(500),
    ctx.admin.from('vantage_credit_requests').select(cols).in('status', ['APPROVED', 'REJECTED', 'CANCELLED']).order('created_at', { ascending: false }).limit(100),
  ]);
  const requests = { data: [...(open.data ?? []), ...(closed.data ?? [])], error: open.error ?? closed.error };
  if (settings.error || !settings.data || requests.error) return json({ error: 'READ_FAILED' }, 503);
  const ids = requests.data.map((r) => r.id);
  const documents = ids.length > 0
    ? await ctx.admin.from('vantage_credit_documents').select('id, request_id, kind, mime, original_name').in('request_id', ids).limit(3500)
    : { data: [], error: null };
  if (documents.error) return json({ error: 'READ_FAILED' }, 503);
  return json({ settings: settings.data, requests: requests.data ?? [], documents: documents.data ?? [] });
}

const ERROR_MAP: Array<[string, number, string]> = [
  ['ADMIN_ACTOR_FORBIDDEN', 403, 'FORBIDDEN'], ['VANTAGE_REASON_REQUIRED', 400, 'REASON_REQUIRED'],
  ['VANTAGE_NOTE_REQUIRED', 400, 'NOTE_REQUIRED'], ['VANTAGE_SETTINGS_INVALID', 400, 'INVALID_INPUT'],
  ['VANTAGE_STATE_INVALID', 409, 'STATE_INVALID'], ['VANTAGE_NOT_FOUND', 404, 'NOT_FOUND'],
];

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body: Record<string, unknown> | null = null;
  try { body = JSON.parse(await request.text()); } catch { body = null; }
  const id = typeof body?.id === 'string' && uuid.test(body.id) ? body.id : null;
  const note = typeof body?.note === 'string' ? body.note : '';
  const reference = typeof body?.studyReference === 'string' ? body.studyReference : null;
  let call;
  if (body?.action === 'settings' && typeof body.enabled === 'boolean') {
    call = ctx.admin.rpc('vantage_credit_set_settings_server', { p_actor_user_id: ctx.userId, p_enabled: body.enabled, p_reason: note });
  } else if (id && (body?.status === 'IN_STUDY' || body?.status === 'APPROVED' || body?.status === 'REJECTED') && body.action === 'decide') {
    call = ctx.admin.rpc('vantage_credit_decide_server', { p_actor_user_id: ctx.userId, p_request_id: id, p_new_status: body.status, p_note: note, p_study_reference: reference });
  } else return json({ error: 'INVALID_REQUEST' }, 400);
  const { data, error } = await call;
  if (error) {
    for (const [code, status, key] of ERROR_MAP) if (error.message.includes(code)) return json({ error: key }, status);
    return json({ error: 'WRITE_FAILED' }, 503);
  }
  return json({ ok: true, result: data });
}

import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { PQR_STATUSES } from '@/lib/pqr/pqr';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const status = new URL(request.url).searchParams.get('status');
  if (status && status !== 'open' && !(PQR_STATUSES as readonly string[]).includes(status)) return json({ error: 'INVALID_REQUEST' }, 400);
  let q = ctx.admin.from('pqr_cases')
    .select('id, radicado, kind, area, subject, description, contact_name, contact_email, user_id, status, response, internal_note, response_target_at, responded_at, created_at')
    .order('created_at', { ascending: false }).limit(200);
  if (!status || status === 'open') q = q.in('status', ['RECIBIDO', 'EN_TRAMITE']); else q = q.eq('status', status);
  const { data, error } = await q;
  if (error) return json({ error: 'READ_FAILED' }, 503);
  return json({ cases: data ?? [] });
}

const ERRORS: Array<[string, number, string]> = [
  ['PQR_NOT_FOUND', 404, 'NOT_FOUND'], ['PQR_STATE_INVALID', 409, 'STATE_INVALID'],
  ['PQR_RESPONSE_REQUIRED', 400, 'RESPONSE_REQUIRED'], ['ADMIN_ACTOR_FORBIDDEN', 403, 'FORBIDDEN'],
];

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let b: Record<string, unknown> | null = null;
  try { b = JSON.parse(await request.text()); } catch { b = null; }
  if (!b || typeof b.id !== 'string' || !uuid.test(b.id) || typeof b.status !== 'string' || !(PQR_STATUSES as readonly string[]).includes(b.status)) {
    return json({ error: 'INVALID_REQUEST' }, 400);
  }
  const response = typeof b.response === 'string' ? b.response.slice(0, 4000) : null;
  const note = typeof b.internalNote === 'string' ? b.internalNote.slice(0, 2000) : null;
  const { data, error } = await ctx.admin.rpc('update_pqr_case_server', {
    p_actor_user_id: ctx.userId, p_case_id: b.id, p_status: b.status, p_response: response, p_internal_note: note,
  });
  if (error) {
    const hit = ERRORS.find(([code]) => error.message.includes(code));
    return hit ? json({ error: hit[2] }, hit[1]) : json({ error: 'UNAVAILABLE' }, 503);
  }
  return json({ ok: true, result: data });
}

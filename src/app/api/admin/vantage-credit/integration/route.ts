import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// This route records a local review only. It cannot dispatch anything or receive provider events.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 1024) return json({ error: 'INVALID_REQUEST' }, 400);
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'INVALID_REQUEST' }, 400);
  } catch { return json({ error: 'INVALID_REQUEST' }, 400); }
  const { id, expectedVersion, fingerprint, confirmed } = body;
  if (Object.keys(body).some(k => !['id','expectedVersion','fingerprint','confirmed'].includes(k)) ||
    typeof id !== 'string' || !uuid.test(id) || typeof expectedVersion !== 'number' ||
    !Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion >= 30 ||
    typeof fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint) || confirmed !== true)
    return json({ error: 'INVALID_REQUEST' }, 400);
  const { data, error } = await ctx.admin.rpc('vantage_credit_prepare_integration_server', {
    p_actor_user_id: ctx.userId, p_request_id: id, p_expected_version: expectedVersion,
    p_expected_fingerprint: fingerprint, p_confirmed: confirmed,
  });
  if (error) {
    if (error.message.includes('ADMIN_ACTOR_FORBIDDEN')) return json({ error: 'FORBIDDEN' }, 403);
    if (error.message.includes('VANTAGE_NOT_FOUND')) return json({ error: 'NOT_FOUND' }, 404);
    if (error.message.includes('VANTAGE_PREFLIGHT_INVALID')) return json({ error: 'INVALID_REQUEST' }, 400);
    if (error.message.includes('VANTAGE_PREFLIGHT_CONFLICT')) return json({ error: 'STATE_CONFLICT' }, 409);
    return json({ error: 'WRITE_FAILED' }, 503);
  }
  return json({ ok: true, result: data });
}

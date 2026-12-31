import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { validPilotChecks } from '@/lib/credit/vantage-pilot-readiness';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 2048) return json({ error: 'INVALID_REQUEST' }, 400);
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'INVALID_REQUEST' }, 400);
  } catch { return json({ error: 'INVALID_REQUEST' }, 400); }
  const { fingerprint, expectedDecision, action, checks, idempotencyKey, confirmed } = body;
  if (Object.keys(body).some(key => !['fingerprint','expectedDecision','action','checks','idempotencyKey','confirmed'].includes(key))
    || typeof fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint)
    || (expectedDecision !== null && (typeof expectedDecision !== 'string' || !uuid.test(expectedDecision)))
    || (action !== 'ACCEPT' && action !== 'WITHDRAW') || !validPilotChecks(action, checks)
    || typeof idempotencyKey !== 'string' || !uuid.test(idempotencyKey) || confirmed !== true) {
    return json({ error: 'INVALID_REQUEST' }, 400);
  }
  const { data, error } = await ctx.admin.rpc('vantage_credit_record_pilot_acceptance_server', {
    p_actor_user_id: ctx.userId, p_expected_fingerprint: fingerprint, p_expected_decision: expectedDecision,
    p_action: action, p_checks: checks, p_idempotency_key: idempotencyKey, p_confirmed: confirmed,
  });
  if (error) {
    if (error.message.includes('ADMIN_ACTOR_FORBIDDEN')) return json({ error: 'FORBIDDEN' }, 403);
    if (error.message.includes('VANTAGE_PILOT_INVALID')) return json({ error: 'INVALID_REQUEST' }, 400);
    if (error.message.includes('VANTAGE_PILOT_BLOCKED')) return json({ error: 'PILOT_BLOCKED' }, 409);
    if (error.message.includes('VANTAGE_PILOT_CONFLICT')) return json({ error: 'STATE_CHANGED' }, 409);
    return json({ error: 'WRITE_FAILED' }, 503);
  }
  return json({ ok: true, result: data });
}

import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { PROVIDER_EVENTS, PROVIDER_HISTORY_LIMIT } from '@/lib/credit/vantage-provider';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validUuid = (v: unknown): v is string => typeof v === 'string' && uuid.test(v);

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 2048) return json({ error: 'INVALID_REQUEST' }, 400);
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object') return json({ error: 'INVALID_REQUEST' }, 400);
  } catch { return json({ error: 'INVALID_REQUEST' }, 400); }
  const { id, eventType, providerReference, evidenceReference, occurredOn, amountCop, expectedVersion, idempotencyKey, confirmed } = body;
  if (!validUuid(id) || !validUuid(idempotencyKey) || confirmed !== true
    || typeof eventType !== 'string' || !(PROVIDER_EVENTS as readonly string[]).includes(eventType)
    || typeof providerReference !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$/.test(providerReference.trim())
    || typeof evidenceReference !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._/-]{2,119}$/.test(evidenceReference.trim())
    || typeof occurredOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)
    || typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion >= PROVIDER_HISTORY_LIMIT
    || (eventType === 'DISBURSED' ? typeof amountCop !== 'number' || !Number.isSafeInteger(amountCop) || amountCop < 1 || amountCop > 150_000_000
      : amountCop !== null)) return json({ error: 'INVALID_REQUEST' }, 400);
  const { data, error } = await ctx.admin.rpc('vantage_credit_record_provider_event_server', {
    p_actor_user_id: ctx.userId, p_request_id: id, p_event_type: eventType, p_provider_reference: providerReference.trim(),
    p_evidence_reference: evidenceReference.trim(), p_occurred_on: occurredOn, p_disbursed_amount_cop: amountCop,
    p_expected_version: expectedVersion, p_idempotency_key: idempotencyKey, p_confirmed: confirmed,
  });
  if (error) {
    if (error.message.includes('ADMIN_ACTOR_FORBIDDEN')) return json({ error: 'FORBIDDEN' }, 403);
    if (error.message.includes('VANTAGE_NOT_FOUND')) return json({ error: 'NOT_FOUND' }, 404);
    if (error.code === '22008' || error.code === '22007' || error.message.includes('VANTAGE_PROVIDER_INVALID')) return json({ error: 'INVALID_REQUEST' }, 400);
    if (/VANTAGE_PROVIDER_(STATE_INVALID|CONFLICT|LIMIT)/.test(error.message)) return json({ error: 'STATE_CONFLICT' }, 409);
    return json({ error: 'WRITE_FAILED' }, 503);
  }
  return json({ ok: true, result: data });
}

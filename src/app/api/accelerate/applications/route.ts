import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { buildAccelerationConsent } from '@/lib/accelerate/credit-consent';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const MAX_BODY_BYTES = 2 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' },
});

async function authenticate(request: Request) {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  const auth = await createAuthenticatedRequestContext(request);
  if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
  return auth;
}

const ERRORS: Array<[string, number, string]> = [
  ['ACCELERATE_APPLICATION_DISABLED', 409, 'DISABLED'], ['ACCELERATE_LOAN_NOT_ELIGIBLE', 409, 'LOAN_NOT_ELIGIBLE'],
  ['ACCELERATE_INSUFFICIENT_CREDIT', 409, 'INSUFFICIENT_CREDIT'], ['ACCELERATE_AMOUNT_OUT_OF_RANGE', 400, 'AMOUNT_OUT_OF_RANGE'],
  ['ACCELERATE_OPEN_REQUEST', 409, 'OPEN_REQUEST'], ['ACCELERATE_STATE_INVALID', 409, 'STATE_INVALID'],
  ['ACCELERATE_NOT_FOUND', 404, 'NOT_FOUND'], ['PISAO_NOT_FOUND', 404, 'NOT_FOUND'], ['ACCELERATE_REQUEST_INVALID', 400, 'INVALID_REQUEST'],
];

/** Own data only. Never returns other users, referred identities or admin notes. */
export async function GET(request: Request) {
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const admin = createAdminClient();
    const settings = await admin.from('ctg_accelerate_application_settings').select('enabled').eq('id', true).maybeSingle();
    if (settings.error || !settings.data) return json({ error: 'UNAVAILABLE' }, 503);
    const [eligible, held, loans, apps] = await Promise.all([
      admin.from('ctg_accelerate_reward_events').select('credit_cents').eq('referrer_user_id', auth.user.id).eq('status', 'ELIGIBLE').limit(1001),
      admin.from('ctg_accelerate_credit_applications').select('credit_cents').eq('user_id', auth.user.id).in('status', ['REQUESTED', 'APPLIED']).limit(1001),
      admin.from('pisao_loans').select('id, amount_cop, payment_reference, term_months').eq('user_id', auth.user.id).eq('status', 'ACTIVE').eq('acceleration_allowed', true).limit(20),
      admin.from('ctg_accelerate_credit_applications').select('id, loan_id, amount_cop, status, created_at, decided_at').eq('user_id', auth.user.id).order('created_at', { ascending: false }).limit(50),
    ]);
    if (eligible.error || held.error || loans.error || apps.error) return json({ error: 'UNAVAILABLE' }, 503);
    const sum = (rows: Array<{ credit_cents: number | string }>) => rows.reduce((t, r) => t + Number(r.credit_cents), 0);
    const availableCents = sum(eligible.data ?? []) - sum(held.data ?? []);
    if (!Number.isSafeInteger(availableCents)) return json({ error: 'UNAVAILABLE' }, 503);
    return json({
      enabled: settings.data.enabled,
      availableCents: Math.max(availableCents, 0),
      loans: settings.data.enabled ? (loans.data ?? []) : [],
      applications: apps.data ?? [],
    });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: 'INVALID_REQUEST' }, 400);
    let body: Record<string, unknown> | null = null;
    try { body = JSON.parse(raw); } catch { body = null; }
    const admin = createAdminClient();

    if (body?.action === 'cancel' && typeof body.id === 'string' && uuid.test(body.id)) {
      const { data, error } = await admin.rpc('ctg_accelerate_cancel_application_server', { p_user_id: auth.user.id, p_application_id: body.id });
      if (error) return mapError(error.message);
      return json({ ok: true, result: data });
    }
    if (body?.action !== 'request' || typeof body.loanId !== 'string' || !uuid.test(body.loanId)
        || typeof body.amountCop !== 'number' || !Number.isSafeInteger(body.amountCop) || body.amountCop < 1 || body.amountCop > 100_000_000
        || typeof body.idempotencyKey !== 'string' || body.idempotencyKey.length < 8 || body.idempotencyKey.length > 100) {
      return json({ error: 'INVALID_REQUEST' }, 400);
    }
    const { data: loan } = await admin.from('pisao_loans').select('payment_reference').eq('id', body.loanId).eq('user_id', auth.user.id).maybeSingle();
    if (!loan) return json({ error: 'NOT_FOUND' }, 404);
    const acceptedAt = new Date();
    const consent = buildAccelerationConsent({ paymentReference: loan.payment_reference, amountCop: body.amountCop, acceptedAt });
    // Preview: the exact text the user will accept; nothing is stored until accept === true.
    if (body.accept !== true) return json({ ok: true, preview: true, consentText: consent.text });
    const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
    const { data, error } = await admin.rpc('ctg_accelerate_request_application_server', {
      p_user_id: auth.user.id, p_loan_id: body.loanId, p_amount_cop: body.amountCop, p_consent_version: consent.version,
      p_consent_sha256: consent.sha256, p_consent_snapshot: consent.text, p_accepted_ip: forwarded.slice(0, 64),
      p_idempotency_key: body.idempotencyKey,
    });
    if (error) return mapError(error.message);
    return json({ ok: true, result: data }, data?.replayed ? 200 : 201);
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

function mapError(message: string) {
  for (const [code, status, key] of ERRORS) if (message.includes(code)) return json({ error: key }, status);
  return json({ error: 'UNAVAILABLE' }, 503);
}

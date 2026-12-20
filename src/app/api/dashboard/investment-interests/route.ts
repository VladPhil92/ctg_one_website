import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { buildInterestRequest, buildInterestPreview, isInterestStatus, type InterestRequestView } from '@/lib/investment/interest-requests';

export const dynamic = 'force-dynamic';
const MAX_BODY_BYTES = 4 * 1024;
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

async function readBody(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

// Ownership is enforced here: every query is scoped to the authenticated user id.
export async function GET(request: Request) {
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const admin = createAdminClient();
    if (new URL(request.url).searchParams.get('view') === 'summary') {
      const { data, error } = await admin.from('investment_interest_requests')
        .select('id, user_id, offering_label, status, updated_at')
        .eq('user_id', auth.user.id).order('created_at', { ascending: false }).limit(50);
      const preview = error ? null : buildInterestPreview(auth.user.id, data);
      return preview ? json(preview) : json({ error: 'UNAVAILABLE' }, 503);
    }
    const { data: rows, error } = await admin.from('investment_interest_requests')
      .select('id, modality, offering_label, share_tenths, quoted_amount_cop, term_months, message, status, user_note, created_at, updated_at')
      .eq('user_id', auth.user.id).order('created_at', { ascending: false }).limit(50);
    if (error) return json({ error: 'UNAVAILABLE' }, 503);
    const ids = (rows ?? []).map(r => r.id);
    const events = ids.length ? await admin.from('investment_interest_request_events')
      .select('id, request_id, to_status, note, created_at').in('request_id', ids).eq('visible_to_user', true)
      .order('created_at', { ascending: true }) : { data: [], error: null };
    if (events.error) return json({ error: 'UNAVAILABLE' }, 503);
    const requests: InterestRequestView[] = (rows ?? []).filter(r => isInterestStatus(r.status)).map(r => ({
      id: r.id, modality: r.modality, offeringLabel: r.offering_label, shareTenths: r.share_tenths,
      quotedAmountCop: r.quoted_amount_cop === null ? null : Number(r.quoted_amount_cop), termMonths: r.term_months,
      message: r.message, status: r.status, userNote: r.user_note, createdAt: r.created_at, updatedAt: r.updated_at,
      events: (events.data ?? []).filter(e => e.request_id === r.id && isInterestStatus(e.to_status))
        .map(e => ({ id: e.id, toStatus: e.to_status, note: e.note, createdAt: e.created_at })),
    }));
    return json({ ownerId: auth.user.id, requests });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const params = buildInterestRequest(await readBody(request));
    if (!params) return json({ error: 'INVALID_REQUEST' }, 400);
    const { data, error } = await createAdminClient().rpc('submit_investment_interest_request_server', { p_user_id: auth.user.id, ...params });
    if (error) {
      if (error.message.includes('INTEREST_OPEN_LIMIT')) return json({ error: 'OPEN_LIMIT' }, 409);
      if (error.message.includes('INTEREST_RATE_LIMIT')) return json({ error: 'RATE_LIMIT' }, 429);
      return json({ error: 'UNAVAILABLE' }, 503);
    }
    return json({ ok: true, result: data }, data?.replayed || data?.duplicate ? 200 : 201);
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const body = await readBody(request) as { id?: unknown; action?: unknown } | null;
    if (!body || typeof body.id !== 'string' || !uuid.test(body.id) || body.action !== 'withdraw') return json({ error: 'INVALID_REQUEST' }, 400);
    const { data, error } = await createAdminClient().rpc('withdraw_investment_interest_request_server', { p_user_id: auth.user.id, p_request_id: body.id });
    if (error) {
      if (error.message.includes('INTEREST_NOT_FOUND')) return json({ error: 'NOT_FOUND' }, 404);
      if (error.message.includes('INTEREST_TRANSITION_NOT_ALLOWED')) return json({ error: 'NOT_ALLOWED' }, 409);
      return json({ error: 'UNAVAILABLE' }, 503);
    }
    return json({ ok: true, result: data });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

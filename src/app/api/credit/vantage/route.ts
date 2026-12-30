import { NextResponse } from 'next/server';

import { sameOrigin } from '@/lib/auth/account-security';
import { buildVantageConsent } from '@/lib/credit/vantage-consent';
import { VANTAGE_MAX_AMOUNT_COP, entitiesFor } from '@/lib/credit/vantage-credit';
import { providerSummary, PROVIDER_HISTORY_LIMIT, type ProviderPublicEvent } from '@/lib/credit/vantage-provider';
import { clientIp } from '@/lib/security/client-ip';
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
  ['VANTAGE_DISABLED', 409, 'DISABLED'], ['VANTAGE_KYC_REQUIRED', 403, 'KYC_REQUIRED'],
  ['VANTAGE_GARNISHMENT_BLOCKED', 409, 'GARNISHMENT_BLOCKED'], ['VANTAGE_CONTEST_REQUIRED', 409, 'CONTEST_REQUIRED'],
  ['VANTAGE_OPEN_REQUEST', 409, 'OPEN_REQUEST'], ['VANTAGE_STATE_INVALID', 409, 'STATE_INVALID'],
  ['VANTAGE_NOT_FOUND', 404, 'NOT_FOUND'], ['VANTAGE_DOCUMENTS_REQUIRED', 409, 'DOCUMENTS_REQUIRED'], ['VANTAGE_REQUEST_INVALID', 400, 'INVALID_REQUEST'],
];
function mapError(message: string) {
  for (const [code, status, key] of ERRORS) if (message.includes(code)) return json({ error: key }, status);
  return json({ error: 'UNAVAILABLE' }, 503);
}

/** Own data only. Never returns other users or internal decision notes. */
export async function GET(request: Request) {
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const admin = createAdminClient();
    const [settings, requests, pending, profile] = await Promise.all([
      admin.from('vantage_credit_settings').select('enabled').eq('id', true).maybeSingle(),
      admin.from('vantage_credit_requests')
        .select('id, profile_kind, entity, requested_amount_cop, portfolio_purchase_requested, status, created_at, updated_at, decided_at')
        .eq('user_id', auth.user.id).order('created_at', { ascending: false }).limit(20),
      admin.from('vantage_credit_documents').select('kind, original_name').eq('user_id', auth.user.id).is('request_id', null).limit(10),
      auth.supabase.from('profiles').select('kyc_status').eq('id', auth.user.id).maybeSingle(),
    ]);
    if (settings.error || !settings.data || requests.error || pending.error || profile.error) return json({ error: 'UNAVAILABLE' }, 503);
    const ownRequests = requests.data ?? [];
    const ids = ownRequests.map(r => r.id);
    const providerEvents = ids.length > 0
      ? await admin.from('vantage_credit_provider_events').select('request_id, sequence, event_type, occurred_on, voids_sequence')
        .in('request_id', ids).limit(20 * PROVIDER_HISTORY_LIMIT)
      : { data: [], error: null };
    const correctionData = ids.length ? await admin.rpc('vantage_credit_corrections_snapshot_server', {
      p_requester_user_id: auth.user.id, p_request_ids: ids, p_admin: false,
    }) : { data: { corrections: [] }, error: null };
    if (providerEvents.error || correctionData.error || !Array.isArray(correctionData.data?.corrections)) return json({ error: 'UNAVAILABLE' }, 503);
    const incidentData = ids.length ? await admin.rpc('vantage_credit_incidents_snapshot_server', {
      p_requester_user_id: auth.user.id, p_request_ids: ids, p_admin: false,
    }) : { data: { pendingRequestIds: [] }, error: null };
    const pendingIncidentRequests = incidentData.error || !Array.isArray(incidentData.data?.pendingRequestIds) ? null : incidentData.data.pendingRequestIds;
    // Informational only, so the form can say up front that identity must be verified first. The database still
    // enforces KYC on every upload and on the request itself.
    return json({
      enabled: settings.data.enabled, kycVerified: profile.data?.kyc_status === 'verified',
      pendingIncidentRequests, corrections: correctionData.data.corrections, requests: ownRequests.map(r => ({ ...r, provider: providerSummary((providerEvents.data ?? []).filter(e => e.request_id === r.id) as ProviderPublicEvent[]) })), pendingDocuments: pending.data ?? [],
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
      const { data, error } = await admin.rpc('vantage_credit_cancel_server', { p_user_id: auth.user.id, p_request_id: body.id });
      if (error) return mapError(error.message);
      return json({ ok: true, result: data });
    }

    const profile = body?.profile === 'pensionado' || body?.profile === 'docente' ? body.profile : null;
    const entity = typeof body?.entity === 'string' ? body.entity : '';
    const fullName = typeof body?.fullName === 'string' ? body.fullName.replace(/\s+/g, ' ').trim() : '';
    const phone = typeof body?.contactPhone === 'string' ? body.contactPhone.replace(/\s+/g, '') : '';
    if (body?.action !== 'request' || !profile || fullName.length < 5 || fullName.length > 120 || !entitiesFor(profile).includes(entity)
        || typeof body.hasGarnishments !== 'boolean' || typeof body.hasOtherCredits !== 'boolean'
        || (profile === 'docente' && body.appointedByContest !== true)
        || typeof body.amountCop !== 'number' || !Number.isSafeInteger(body.amountCop) || body.amountCop < 1 || body.amountCop > VANTAGE_MAX_AMOUNT_COP
        || !/^[0-9]{10}$/.test(phone)
        || (body.accept === true && (typeof body.idempotencyKey !== 'string' || body.idempotencyKey.length < 8 || body.idempotencyKey.length > 100))) {
      return json({ error: 'INVALID_REQUEST' }, 400);
    }
    if (body.hasGarnishments) return json({ error: 'GARNISHMENT_BLOCKED' }, 409);

    // The preview fixes the acceptance instant; accepting must echo it so the stored text and hash are exactly what
    // the user read. Only a recent, non-future instant is honoured.
    let acceptedAt = new Date();
    if (body.accept === true) {
      const echoed = typeof body.acceptedAt === 'string' ? new Date(body.acceptedAt) : null;
      const age = echoed ? Date.now() - echoed.getTime() : NaN;
      if (!echoed || !Number.isFinite(age) || age < -5_000 || age > 30 * 60_000) return json({ error: 'CONSENT_EXPIRED' }, 409);
      acceptedAt = echoed;
    }
    const consent = buildVantageConsent({
      fullName,
      profileLabel: profile === 'pensionado' ? 'Pensionado' : 'Docente del sector público',
      entity, amountCop: body.amountCop, hasOtherCredits: body.hasOtherCredits, acceptedAt,
    });
    // Preview: the exact text the user will accept; nothing is stored until accept === true.
    if (body.accept !== true) return json({ ok: true, preview: true, consentText: consent.text, consentHash: consent.sha256, acceptedAt: acceptedAt.toISOString() });
    if (body.consentHash !== consent.sha256) return json({ error: 'CONSENT_CHANGED' }, 409);
    const { data, error } = await admin.rpc('vantage_credit_request_server', {
      p_user_id: auth.user.id, p_full_name: fullName, p_profile_kind: profile === 'pensionado' ? 'PENSIONADO' : 'DOCENTE', p_entity: entity,
      p_appointed_by_contest: profile === 'docente' ? true : null, p_has_garnishments: false,
      p_has_other_credits: body.hasOtherCredits, p_amount_cop: body.amountCop, p_contact_phone: phone,
      p_consent_version: consent.version, p_consent_sha256: consent.sha256, p_consent_snapshot: consent.text,
      p_accepted_ip: clientIp(request), p_idempotency_key: body.idempotencyKey,
    });
    if (error) return mapError(error.message);
    return json({ ok: true, result: data }, data?.replayed ? 200 : 201);
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

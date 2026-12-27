import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { WALLET_CRYPTO_DESTINATIONS } from '@/lib/wallet-crypto-topups';
import { walletCryptoReadiness } from '@/lib/wallet-crypto-readiness';

export const dynamic = 'force-dynamic';

// Operator queue for crypto top-up claims that automatic on-chain settlement
// could not credit (shared receiving address, unconfigured RPC, mismatch...).
// SUPER_ADMIN only. Crediting additionally requires MFA (aal2) and writes a
// balanced journal entry through reconcile_wallet_crypto_topup_server.

const MAX_BODY_BYTES = 4 * 1024;
const NOTE_MIN = 10;
const NOTE_MAX = 500;
// Decimal string only: the amount is compared by PostgreSQL in numeric(40,18),
// never parsed as a JavaScript number.
const DECIMAL_AMOUNT = /^\d{1,22}(\.\d{1,18})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Context = NonNullable<Awaited<ReturnType<typeof createAuthenticatedRequestContext>>>;

function json(body: unknown, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

async function authorize(request: Request, requireMfa: boolean): Promise<{ context: Context } | NextResponse> {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'CRYPTO_TOPUP_OPERATIONS_UNAVAILABLE' }, 503);
  }
  const context = await createAuthenticatedRequestContext(request);
  if (!context) return json({ error: 'UNAUTHORIZED' }, 401);
  const [{ data: profile }, { data: investmentProfile }] = await Promise.all([
    context.supabase.from('profiles').select('role').eq('id', context.user.id).maybeSingle(),
    context.supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', context.user.id).maybeSingle(),
  ]);
  if (profile?.role !== 'admin' || investmentProfile?.investment_role !== 'SUPER_ADMIN') {
    return json({ error: 'FORBIDDEN' }, 403);
  }
  if (requireMfa) {
    const { data: assurance, error } = await context.getAuthenticatorAssuranceLevel();
    if (error || assurance?.currentLevel !== 'aal2') return json({ error: 'MFA_REQUIRED' }, 403);
  }
  return { context };
}

const CLAIM_COLUMNS = [
  'id', 'user_id', 'asset', 'network', 'destination_address', 'amount_cents',
  'crypto_amount_expected', 'onchain_received_amount', 'normalized_tx_hash', 'state',
  'confirmations', 'settlement_binding', 'validation_data', 'validation_checked_at',
  'rejection_reason', 'created_at', 'confirmed_at',
].join(',');

export async function GET(request: NextRequest) {
  const auth = await authorize(request, false);
  if (auth instanceof NextResponse) return auth;
  const admin = createAdminClient();

  const [{ data: pending, error: pendingError }, { data: recent, error: recentError }] = await Promise.all([
    admin.from('wallet_crypto_topup_claims').select(CLAIM_COLUMNS)
      .in('state', ['manual_review', 'confirming', 'submitted']).order('created_at', { ascending: true }).limit(100),
    admin.from('wallet_crypto_topup_claims').select(CLAIM_COLUMNS)
      .in('state', ['confirmed', 'rejected']).order('updated_at', { ascending: false }).limit(20),
  ]);
  if (pendingError || recentError) return json({ error: 'CRYPTO_TOPUP_READ_FAILED' }, 503);

  const claims = [...(pending ?? []), ...(recent ?? [])] as unknown as Array<{ id: string; user_id: string }>;
  const userIds = Array.from(new Set(claims.map(claim => claim.user_id)));
  const names = new Map<string, string>();
  if (userIds.length) {
    const { data: profiles } = await admin.from('profiles').select('id,email,full_name').in('id', userIds);
    for (const profile of profiles ?? []) names.set(profile.id, profile.full_name || profile.email || profile.id);
  }
  const decorate = (rows: unknown) => (rows as Array<{ user_id: string }>).map(row => ({ ...row, user_label: names.get(row.user_id) ?? row.user_id }));
  // Names of missing configuration only, never values.
  const readiness = walletCryptoReadiness(process.env, WALLET_CRYPTO_DESTINATIONS.map((item) => item.asset));
  return json({ pending: decorate(pending ?? []), recent: decorate(recent ?? []), readiness });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, true);
  if (auth instanceof NextResponse) return auth;
  const { context } = auth;

  const origin = request.headers.get('origin');
  const allowedOrigin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  if (!origin || origin !== new URL(allowedOrigin).origin) return json({ error: 'INVALID_ORIGIN' }, 403);

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return json({ error: 'INVALID_REQUEST' }, 400);
  let body: unknown;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: 'INVALID_REQUEST' }, 400);
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'INVALID_REQUEST' }, 400);
  }
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  const claimId = typeof input?.claimId === 'string' ? input.claimId : '';
  const note = typeof input?.note === 'string' ? input.note.trim() : '';
  if (!input || !UUID.test(claimId)) return json({ error: 'INVALID_REQUEST' }, 400);
  if (note.length < NOTE_MIN || note.length > NOTE_MAX) return json({ error: 'NOTE_REQUIRED' }, 400);

  const admin = createAdminClient();
  let result;
  if (input.action === 'reconcile') {
    const received = typeof input.receivedAmount === 'string' ? input.receivedAmount.trim() : '';
    if (!DECIMAL_AMOUNT.test(received)) return json({ error: 'AMOUNT_INVALID' }, 400);
    result = await admin.rpc('reconcile_wallet_crypto_topup_server', {
      p_actor_user_id: context.user.id,
      p_claim_id: claimId,
      p_received_amount: received,
      p_note: note,
    });
  } else if (input.action === 'reject') {
    result = await admin.rpc('reject_wallet_crypto_topup_server', {
      p_actor_user_id: context.user.id,
      p_claim_id: claimId,
      p_reason: note,
    });
  } else {
    return json({ error: 'INVALID_REQUEST' }, 400);
  }

  if (result.error) {
    const message = result.error.message;
    const known = [
      'CRYPTO_TOPUP_RECEIVED_AMOUNT_INSUFFICIENT',
      'CRYPTO_TOPUP_NOT_IN_MANUAL_REVIEW',
      'CRYPTO_TOPUP_CLAIM_REJECTED',
      'CRYPTO_TOPUP_CLAIM_NOT_FOUND',
      'CRYPTO_TOPUP_COMPATIBILITY_CACHE_DRIFT',
      'CRYPTO_TOPUP_RECONCILIATION_NOTE_REQUIRED',
      'CRYPTO_TOPUP_REJECTION_REASON_REQUIRED',
    ].find(code => message.includes(code));
    if (known) return json({ error: known }, 409);
    if (message.includes('INVESTMENT_ACTOR_FORBIDDEN')) return json({ error: 'FORBIDDEN' }, 403);
    return json({ error: 'CRYPTO_TOPUP_ACTION_FAILED' }, 503);
  }
  return json({ ok: true, result: result.data });
}

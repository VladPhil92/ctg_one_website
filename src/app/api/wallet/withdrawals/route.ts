import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// Server boundary for Saldo CTG withdrawals (migration 0207). The holder is taken from the session, never from the body;
// every money rule (gate, policy, KYC, verified destination, cooldown, limits, reservation) is enforced by the
// database functions, which only service_role can execute. This handler maps their codes to safe, stable errors.

const MAX_BODY_BYTES = 2 * 1024;

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('set_destination'), masked: z.string().trim().min(4).max(80) }),
  z.object({
    action: z.literal('request'),
    amountCents: z.number().int().positive().max(10_000_000_000_00),
    requestKey: z.string().regex(/^[a-z0-9_.:-]{8,100}$/),
  }),
  z.object({ action: z.literal('cancel'), requestId: z.string().uuid() }),
]);

const ERROR_STATUS: Record<string, number> = {
  WITHDRAWAL_DISABLED: 409,
  WITHDRAWAL_POLICY_NOT_ENFORCED: 409,
  WITHDRAWAL_KYC_REQUIRED: 409,
  WITHDRAWAL_DESTINATION_REQUIRED: 409,
  WITHDRAWAL_DESTINATION_UNVERIFIED: 409,
  WITHDRAWAL_DESTINATION_COOLDOWN: 409,
  WITHDRAWAL_DESTINATION_LOCKED: 409,
  WITHDRAWAL_DESTINATION_INVALID: 422,
  WITHDRAWAL_BELOW_MINIMUM: 422,
  WITHDRAWAL_ABOVE_REQUEST_LIMIT: 422,
  WITHDRAWAL_ABOVE_24H_LIMIT: 422,
  WITHDRAWAL_ABOVE_30D_LIMIT: 422,
  WITHDRAWAL_INVALID: 422,
  WITHDRAWAL_REPLAY_CONFLICT: 409,
  WITHDRAWAL_NOT_FOUND: 404,
  WITHDRAWAL_NOT_CANCELLABLE: 409,
  HOLD_DISABLED: 409,
  HOLD_INSUFFICIENT: 409,
  HOLD_WALLET_MISSING: 409,
  HOLD_ACCOUNT_INACTIVE: 409,
  HOLD_CACHE_DRIFT: 503,
};

function json(body: unknown, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

// Maps a database exception to a stable code. Anything unknown is a generic failure: raw messages never reach the browser.
function withdrawalErrorCode(message: string | undefined | null): string {
  const text = message ?? '';
  const known = Object.keys(ERROR_STATUS).find(code => text.includes(code));
  if (known) return known;
  if (text.includes('payout destination')) return 'WITHDRAWAL_DESTINATION_INVALID';
  return 'WITHDRAWAL_FAILED';
}

async function sessionUser() {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: json({ error: 'UNAVAILABLE' }, 503) } as const;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: json({ error: 'UNAUTHORIZED' }, 401) } as const;
  return { supabase, user, admin: createAdminClient() } as const;
}

export async function GET() {
  const ctx = await sessionUser();
  if ('error' in ctx) return ctx.error;

  const [status, policy, destination, requests] = await Promise.all([
    // The fund-hold gate is not readable by service_role on purpose (0188): the status comes from a server function.
    ctx.admin.rpc('get_wallet_withdrawal_status_server'),
    ctx.admin.from('investment_withdrawal_policy')
      .select('enforced, min_amount_cents, max_per_request_cents, max_per_24h_cents, max_per_30d_cents, destination_cooldown_hours, request_expiry_days')
      .eq('singleton', true).maybeSingle(),
    // Own rows only, through the user's session (RLS).
    ctx.supabase.from('wallet_payout_destinations')
      .select('destination_masked, destination_fingerprint, changed_at, verified_at, verified_fingerprint').maybeSingle(),
    ctx.supabase.from('wallet_withdrawal_requests')
      .select('id, amount_cents, status, destination_masked, expires_at, created_at, paid_at, review_reason')
      .order('created_at', { ascending: false }).limit(20),
  ]);
  if (status.error || policy.error || destination.error || requests.error || !status.data) return json({ error: 'READ_FAILED' }, 503);

  const p = policy.data;
  const flags = status.data as { gate_enabled: boolean; hold_gate_enabled: boolean };
  const open = Boolean(flags.gate_enabled && p?.enforced && flags.hold_gate_enabled);
  const d = destination.data;
  const verified = Boolean(d && d.verified_at && d.verified_fingerprint === d.destination_fingerprint);
  const cooldownEndsAt = d && p?.destination_cooldown_hours != null
    ? new Date(new Date(d.changed_at).getTime() + p.destination_cooldown_hours * 3_600_000).toISOString()
    : null;

  return json({
    open,
    limits: open && p ? {
      minAmountCents: p.min_amount_cents, maxPerRequestCents: p.max_per_request_cents,
      maxPer24hCents: p.max_per_24h_cents, maxPer30dCents: p.max_per_30d_cents,
      destinationCooldownHours: p.destination_cooldown_hours, requestExpiryDays: p.request_expiry_days,
    } : null,
    destination: d ? { masked: d.destination_masked, verified, cooldownEndsAt } : null,
    requests: (requests.data ?? []).map(r => ({
      id: r.id, amountCents: r.amount_cents, status: r.status, destinationMasked: r.destination_masked,
      expiresAt: r.expires_at, createdAt: r.created_at, paidAt: r.paid_at,
      // The reason is only meaningful (and only shown) when the operator refused or the payment failed.
      note: ['REJECTED', 'FAILED'].includes(r.status) ? r.review_reason : null,
    })),
  });
}

export async function POST(request: NextRequest) {
  const ctx = await sessionUser();
  if ('error' in ctx) return ctx.error;

  let input: unknown;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: 'INVALID_REQUEST' }, 400);
    input = JSON.parse(raw);
  } catch {
    return json({ error: 'INVALID_REQUEST' }, 400);
  }
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return json({ error: 'INVALID_REQUEST' }, 400);
  const body = parsed.data;
  const userId = ctx.user.id;

  let result;
  if (body.action === 'set_destination') {
    // The fingerprint binds the masked reference to this holder; the real account number is never stored here.
    const fingerprint = createHash('sha256').update(`${userId}|${body.masked.toUpperCase()}`).digest('hex');
    result = await ctx.admin.rpc('set_wallet_payout_destination_server', {
      p_user_id: userId, p_masked: body.masked, p_fingerprint: fingerprint,
    });
  } else if (body.action === 'request') {
    result = await ctx.admin.rpc('request_wallet_withdrawal_server', {
      p_user_id: userId, p_amount_cents: body.amountCents, p_request_key: body.requestKey,
    });
  } else {
    result = await ctx.admin.rpc('cancel_wallet_withdrawal_server', { p_user_id: userId, p_request_id: body.requestId });
  }

  if (result.error) {
    const code = withdrawalErrorCode(result.error.message);
    return json({ error: code }, ERROR_STATUS[code] ?? 503);
  }
  return json({ ok: true, result: body.action === 'set_destination' ? null : result.data });
}

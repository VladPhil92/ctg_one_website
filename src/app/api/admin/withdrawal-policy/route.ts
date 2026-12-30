import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { ADMIN_MFA_REQUIRED_BODY, sessionHasMfa } from '@/lib/auth/admin-mfa';

export const dynamic = 'force-dynamic';

// Server-only boundary for the withdrawal policy (migration 0202). The database functions
// set_withdrawal_policy_server / verify_payout_destination_server re-check the actor role themselves.

const MAX_BODY_BYTES = 4 * 1024;
const REASON_MIN = 10;
const REASON_MAX = 500;
const AUDIT_ACTIONS = ['set_withdrawal_policy', 'verify_payout_destination', 'cancel_withdrawal', 'expire_withdrawal'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CENTS = 10_000_000_000_00; // sanity ceiling: 10.000 millones COP

type Admin = ReturnType<typeof createAdminClient>;
type AdminContext = { userId: string; admin: Admin };

function json(body: unknown, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

async function requireSuperAdmin(): Promise<AdminContext | NextResponse> {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: 'UNAUTHORIZED' }, 401);
  const [{ data: profile }, { data: investmentProfile }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', user.id).maybeSingle(),
  ]);
  if (profile?.role !== 'admin' || investmentProfile?.investment_role !== 'SUPER_ADMIN') return json({ error: 'FORBIDDEN' }, 403);
  if (!(await sessionHasMfa(supabase))) return json(ADMIN_MFA_REQUIRED_BODY, 403);
  return { userId: user.id, admin: createAdminClient() };
}

export async function GET() {
  const context = await requireSuperAdmin();
  if (context instanceof NextResponse) return context;

  const [policy, pending, audit] = await Promise.all([
    context.admin.from('investment_withdrawal_policy').select('*').eq('singleton', true).maybeSingle(),
    // Filtered in SQL before the limit: verified rows can never crowd out newer unverified ones.
    context.admin.rpc('list_pending_payout_destinations_server', { p_limit: 200 }),
    context.admin
      .from('investment_audit_log')
      .select('id, actor_id, action, entity_id, new_value, created_at')
      .in('action', AUDIT_ACTIONS)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);
  if (policy.error || pending.error || audit.error || !policy.data) return json({ error: 'READ_FAILED' }, 503);

  const awaiting = (pending.data ?? []) as { user_id: string; kyc_status: string; bank_account_masked: string | null; payout_destination_fingerprint: string; payout_destination_changed_at: string | null }[];
  const ids = Array.from(new Set([
    ...awaiting.map(row => row.user_id),
    ...(audit.data ?? []).map(row => row.actor_id),
    policy.data.changed_by,
  ].filter((id): id is string => typeof id === 'string')));
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profiles } = await context.admin.from('profiles').select('id, email, full_name').in('id', ids);
    for (const p of profiles ?? []) names.set(p.id, p.full_name || p.email || p.id);
  }
  const label = (id: string | null) => (id ? names.get(id) ?? id : null);
  const p = policy.data;

  return json({
    policy: {
      enforced: p.enforced,
      requireVerifiedKyc: p.require_verified_kyc,
      requireVerifiedDestination: p.require_verified_destination,
      minAmountCents: p.min_amount_cents,
      maxPerRequestCents: p.max_per_request_cents,
      maxPer24hCents: p.max_per_24h_cents,
      maxPer30dCents: p.max_per_30d_cents,
      destinationCooldownHours: p.destination_cooldown_hours,
      requestExpiryDays: p.request_expiry_days,
      reason: p.reason,
      changedAt: p.changed_at,
      changedBy: label(p.changed_by),
    },
    awaitingDestinations: awaiting.map(row => ({
      userId: row.user_id,
      person: label(row.user_id),
      kycStatus: row.kyc_status,
      destinationMasked: row.bank_account_masked,
      fingerprint: row.payout_destination_fingerprint,
      changedAt: row.payout_destination_changed_at,
    })),
    audit: (audit.data ?? []).map(row => ({
      id: row.id,
      action: row.action,
      actor: label(row.actor_id),
      details: row.new_value ?? {},
      createdAt: row.created_at,
    })),
  });
}

const intField = (value: unknown, max: number): number | null | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > max) return null;
  return value;
};

export async function POST(request: NextRequest) {
  const context = await requireSuperAdmin();
  if (context instanceof NextResponse) return context;
  let input: Record<string, unknown> | null = null;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: 'INVALID_REQUEST' }, 400);
    const parsed = JSON.parse(raw);
    input = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return json({ error: 'INVALID_REQUEST' }, 400);
  }
  if (!input) return json({ error: 'INVALID_REQUEST' }, 400);
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length < REASON_MIN || reason.length > REASON_MAX) return json({ error: 'REASON_REQUIRED' }, 400);

  if (input.action === 'verify_destination') {
    if (typeof input.userId !== 'string' || !UUID.test(input.userId)) return json({ error: 'INVALID_REQUEST' }, 400);
    // The fingerprint is the destination the operator reviewed; the database refuses the action if it changed since.
    if (typeof input.expectedFingerprint !== 'string' || input.expectedFingerprint.length < 8 || input.expectedFingerprint.length > 200) return json({ error: 'INVALID_REQUEST' }, 400);
    const { error } = await context.admin.rpc('verify_reviewed_payout_destination_server', {
      p_actor_user_id: context.userId,
      p_participant_user_id: input.userId,
      p_expected_fingerprint: input.expectedFingerprint,
      p_note: reason,
    });
    if (error) {
      if (error.message.includes('cannot verify own')) return json({ error: 'OWN_DESTINATION' }, 409);
      if (error.message.includes('not authorized')) return json({ error: 'FORBIDDEN' }, 403);
      if (error.message.includes('no payout destination')) return json({ error: 'NO_DESTINATION' }, 409);
      if (error.message.includes('payout destination changed')) return json({ error: 'DESTINATION_CHANGED' }, 409);
      return json({ error: 'UPDATE_FAILED' }, 503);
    }
    return json({ ok: true });
  }

  if (input.action === 'set_policy') {
    const patch: Record<string, unknown> = {};
    for (const [key, field] of [['min_amount_cents', 'minAmountCents'], ['max_per_request_cents', 'maxPerRequestCents'], ['max_per_24h_cents', 'maxPer24hCents'], ['max_per_30d_cents', 'maxPer30dCents']] as const) {
      const v = intField(input[field], MAX_CENTS);
      if (v === null) return json({ error: 'INVALID_REQUEST', field }, 400);
      if (v !== undefined) patch[key] = v;
    }
    for (const [key, field, max] of [['destination_cooldown_hours', 'destinationCooldownHours', 24 * 30], ['request_expiry_days', 'requestExpiryDays', 365]] as const) {
      const raw = input[field];
      if (raw === undefined) continue;
      // The cooldown may legitimately be 0 (no waiting period); the expiry may not.
      const ok = typeof raw === 'number' && Number.isInteger(raw) && raw <= max && (key === 'destination_cooldown_hours' ? raw >= 0 : raw > 0);
      if (!ok) return json({ error: 'INVALID_REQUEST', field }, 400);
      patch[key] = raw;
    }
    for (const [key, field] of [['enforced', 'enforced'], ['require_verified_kyc', 'requireVerifiedKyc'], ['require_verified_destination', 'requireVerifiedDestination']] as const) {
      if (input[field] === undefined) continue;
      if (typeof input[field] !== 'boolean') return json({ error: 'INVALID_REQUEST', field }, 400);
      patch[key] = input[field];
    }
    if (!Object.keys(patch).length) return json({ error: 'INVALID_REQUEST' }, 400);

    const { error } = await context.admin.rpc('set_withdrawal_policy_server', {
      p_actor_user_id: context.userId,
      p_policy: patch,
      p_reason: reason,
    });
    if (error) {
      if (error.message.includes('not authorized')) return json({ error: 'FORBIDDEN' }, 403);
      // CHECK constraints: enforcing without every figure, or caps out of order.
      if (error.message.includes('withdrawal_policy_figures_required')) return json({ error: 'FIGURES_REQUIRED' }, 409);
      if (error.message.includes('withdrawal_policy_caps_ordered')) return json({ error: 'CAPS_ORDER' }, 409);
      return json({ error: 'UPDATE_FAILED' }, 503);
    }
    return json({ ok: true });
  }

  return json({ error: 'INVALID_REQUEST' }, 400);
}

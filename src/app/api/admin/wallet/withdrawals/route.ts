import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { ADMIN_MFA_REQUIRED_BODY, sessionHasMfa } from '@/lib/auth/admin-mfa';

export const dynamic = 'force-dynamic';

// Operator boundary for Saldo CTG withdrawals (migration 0207). SUPER_ADMIN or FINANCE_ADMIN with MFA; the database
// functions re-check the role, forbid self-review, require a bank reference to move money and enforce the gate. Only the
// gate itself is SUPER_ADMIN-only.

const MAX_BODY_BYTES = 4 * 1024;
const REASON = z.string().trim().min(10).max(500);

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('set_gate'), enabled: z.boolean(), requireSeparatePayer: z.boolean(), reason: REASON }),
  // The fingerprint is the destination the operator reviewed; the database refuses the action if it changed since.
  z.object({ action: z.literal('verify_destination'), userId: z.string().uuid(), expectedFingerprint: z.string().trim().min(8).max(200), reason: REASON }),
  z.object({ action: z.literal('approve'), requestId: z.string().uuid() }),
  z.object({ action: z.literal('reject'), requestId: z.string().uuid(), reason: REASON }),
  z.object({
    action: z.literal('confirm'), requestId: z.string().uuid(),
    reference: z.string().trim().min(1).max(128), paidAt: z.string().datetime({ offset: true }),
  }),
  z.object({ action: z.literal('fail'), requestId: z.string().uuid(), reason: REASON }),
]);

const ERROR_STATUS: Record<string, number> = {
  WITHDRAWAL_ACTOR_FORBIDDEN: 403,
  WITHDRAWAL_SELF_REVIEW: 409,
  WITHDRAWAL_REASON_REQUIRED: 400,
  WITHDRAWAL_INVALID: 400,
  WITHDRAWAL_REFERENCE_INVALID: 400,
  WITHDRAWAL_DESTINATION_REQUIRED: 409,
  WITHDRAWAL_DESTINATION_UNVERIFIED: 409,
  WITHDRAWAL_DESTINATION_CHANGED: 409,
  WITHDRAWAL_KYC_REQUIRED: 409,
  WITHDRAWAL_NOT_FOUND: 404,
  WITHDRAWAL_NOT_REQUESTED: 409,
  WITHDRAWAL_NOT_APPROVED: 409,
  WITHDRAWAL_REPLAY_CONFLICT: 409,
  WITHDRAWAL_SEPARATE_PAYER_REQUIRED: 409,
  HOLD_REFERENCE_REUSED: 409,
  HOLD_EVIDENCE_REUSED: 409,
};

function json(body: unknown, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

function errorCode(message: string | undefined | null): string {
  const text = message ?? '';
  const known = Object.keys(ERROR_STATUS).find(code => text.includes(code));
  if (known) return known;
  // The hold registry rejects a bank reference that already settled another hold (unique provider/program/evidence).
  if (text.includes('duplicate key') || text.includes('unique')) return 'HOLD_REFERENCE_REUSED';
  return 'WITHDRAWAL_FAILED';
}

async function requireOperator() {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: json({ error: 'UNAVAILABLE' }, 503) } as const;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: json({ error: 'UNAUTHORIZED' }, 401) } as const;
  const [{ data: profile }, { data: investmentProfile }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', user.id).maybeSingle(),
  ]);
  const role = investmentProfile?.investment_role;
  if (profile?.role !== 'admin' || (role !== 'SUPER_ADMIN' && role !== 'FINANCE_ADMIN')) return { error: json({ error: 'FORBIDDEN' }, 403) } as const;
  if (!(await sessionHasMfa(supabase))) return { error: json(ADMIN_MFA_REQUIRED_BODY, 403) } as const;
  return { userId: user.id, role, admin: createAdminClient() } as const;
}

export async function GET() {
  const ctx = await requireOperator();
  if ('error' in ctx) return ctx.error;

  const [status, open, recent, destinations, reconciliation] = await Promise.all([
    ctx.admin.rpc('get_wallet_withdrawal_status_server'),
    ctx.admin.from('wallet_withdrawal_requests')
      .select('id, user_id, amount_cents, status, destination_masked, expires_at, created_at, reviewed_by, reviewed_at')
      .in('status', ['REQUESTED', 'APPROVED']).order('created_at', { ascending: true }).limit(200),
    ctx.admin.from('wallet_withdrawal_requests')
      .select('id, user_id, amount_cents, status, destination_masked, external_reference, paid_at, created_at, review_reason')
      .not('status', 'in', '(REQUESTED,APPROVED)').order('updated_at', { ascending: false }).limit(30),
    // Filtered in SQL before the limit: verified rows can never crowd out newer unverified ones.
    ctx.admin.rpc('list_pending_wallet_payout_destinations_server', { p_limit: 200 }),
    ctx.admin.rpc('get_wallet_withdrawal_reconciliation_server'),
  ]);
  if ([status, open, recent, destinations, reconciliation].some(r => r.error) || !status.data) return json({ error: 'READ_FAILED' }, 503);

  const pending = (destinations.data ?? []) as { user_id: string; destination_masked: string; destination_fingerprint: string; changed_at: string }[];
  const gate = status.data as { gate_enabled: boolean; require_separate_payer: boolean; reason: string | null; changed_at: string | null; hold_gate_enabled: boolean; policy_enforced: boolean };
  const ids = Array.from(new Set([
    ...(open.data ?? []).flatMap(r => [r.user_id, r.reviewed_by]),
    ...(recent.data ?? []).map(r => r.user_id),
    ...pending.map(d => d.user_id),
  ].filter((id): id is string => typeof id === 'string')));
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profiles } = await ctx.admin.from('profiles').select('id, email, full_name, kyc_status').in('id', ids);
    for (const p of profiles ?? []) names.set(p.id, `${p.full_name || p.email || p.id}|${p.kyc_status ?? ''}`);
  }
  const person = (id: string | null) => (id ? (names.get(id) ?? id).split('|')[0] : null);
  const kyc = (id: string) => (names.get(id) ?? '').split('|')[1] || null;

  return json({
    role: ctx.role,
    gate: {
      enabled: gate.gate_enabled, requireSeparatePayer: gate.require_separate_payer,
      reason: gate.reason, changedAt: gate.changed_at,
      policyEnforced: gate.policy_enforced, holdGateEnabled: gate.hold_gate_enabled,
    },
    open: (open.data ?? []).map(r => ({
      id: r.id, userId: r.user_id, person: person(r.user_id), kyc: kyc(r.user_id), amountCents: r.amount_cents, status: r.status,
      destinationMasked: r.destination_masked, expiresAt: r.expires_at, createdAt: r.created_at,
      reviewedBy: person(r.reviewed_by), reviewedAt: r.reviewed_at, reviewedByMe: r.reviewed_by === ctx.userId,
    })),
    recent: (recent.data ?? []).map(r => ({
      id: r.id, person: person(r.user_id), amountCents: r.amount_cents, status: r.status, destinationMasked: r.destination_masked,
      externalReference: r.external_reference, paidAt: r.paid_at, createdAt: r.created_at, note: r.review_reason,
    })),
    destinations: pending.map(d => ({ userId: d.user_id, person: person(d.user_id), kyc: kyc(d.user_id), masked: d.destination_masked, fingerprint: d.destination_fingerprint, changedAt: d.changed_at })),
    reconciliation: reconciliation.data ?? null,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await requireOperator();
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

  let result;
  switch (body.action) {
    case 'set_gate':
      if (ctx.role !== 'SUPER_ADMIN') return json({ error: 'FORBIDDEN' }, 403);
      result = await ctx.admin.rpc('set_wallet_withdrawal_gate_server', {
        p_actor_id: ctx.userId, p_enabled: body.enabled, p_require_separate_payer: body.requireSeparatePayer, p_reason: body.reason,
      });
      break;
    case 'verify_destination':
      result = await ctx.admin.rpc('verify_reviewed_wallet_payout_destination_server', {
        p_actor_id: ctx.userId, p_user_id: body.userId, p_expected_fingerprint: body.expectedFingerprint, p_note: body.reason,
      });
      break;
    case 'approve':
      result = await ctx.admin.rpc('review_wallet_withdrawal_server', { p_actor_id: ctx.userId, p_request_id: body.requestId, p_approve: true, p_reason: null });
      break;
    case 'reject':
      result = await ctx.admin.rpc('review_wallet_withdrawal_server', { p_actor_id: ctx.userId, p_request_id: body.requestId, p_approve: false, p_reason: body.reason });
      break;
    case 'confirm':
      result = await ctx.admin.rpc('confirm_wallet_withdrawal_server', {
        p_actor_id: ctx.userId, p_request_id: body.requestId, p_external_reference: body.reference, p_paid_at: body.paidAt,
      });
      break;
    case 'fail':
      result = await ctx.admin.rpc('fail_wallet_withdrawal_server', { p_actor_id: ctx.userId, p_request_id: body.requestId, p_reason: body.reason });
      break;
  }

  if (result.error) {
    const code = errorCode(result.error.message);
    return json({ error: code }, ERROR_STATUS[code] ?? 503);
  }
  return json({ ok: true });
}

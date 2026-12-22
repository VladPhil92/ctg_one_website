import { NextResponse } from 'next/server';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const [policy, events] = await Promise.all([
    ctx.admin.from('ctg_accelerate_reward_policy').select('enabled, credit_cents_per_referral, max_rewarded_referrals, version, updated_at').eq('id', true).maybeSingle(),
    ctx.admin.from('ctg_accelerate_reward_events').select('id, referrer_user_id, credit_cents, status, policy_version, created_at, reversal_reason').order('created_at', { ascending: false }).limit(100),
  ]);
  if (policy.error || !policy.data || events.error) return json({ error: 'READ_FAILED' }, 503);
  return json({ policy: policy.data, events: events.data });
}

type Body = Record<string, unknown>;
const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function POST(request: Request) {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: 'FORBIDDEN_ORIGIN' }, 403);
  const b = await request.json().catch(() => null) as Body | null;
  if (!b || typeof b.action !== 'string') return json({ error: 'INVALID_INPUT' }, 400);
  const audit = (action: string, id: string, details: Body) =>
    ctx.admin.from('admin_audit_log').insert({ admin_id: ctx.userId, action, target_table: 'ctg_accelerate_reward_policy', target_id: id, details });

  if (b.action === 'set_policy') {
    const credit = b.creditCentsPerReferral, cap = b.maxRewardedReferrals;
    if (typeof b.enabled !== 'boolean' || !Number.isSafeInteger(credit) || !Number.isSafeInteger(cap)
        || (credit as number) < 0 || (credit as number) > 100_000_000 || (cap as number) < 0 || (cap as number) > 1000
        || (b.enabled && ((credit as number) <= 0 || (cap as number) <= 0))) return json({ error: 'INVALID_INPUT' }, 400);
    const { data, error } = await ctx.admin.from('ctg_accelerate_reward_policy')
      .update({ enabled: b.enabled, credit_cents_per_referral: credit, max_rewarded_referrals: cap, updated_by: ctx.userId })
      .eq('id', true).select('version').single();
    if (error || !data) return json({ error: 'WRITE_FAILED' }, 503);
    await ctx.admin.from('admin_audit_log').insert({
      admin_id: ctx.userId, action: 'set_accelerate_reward_policy', target_table: 'ctg_accelerate_reward_policy', target_id: ctx.userId,
      details: { enabled: b.enabled, credit_cents_per_referral: credit, max_rewarded_referrals: cap, version: data.version },
    });
    return json({ ok: true, version: data.version });
  }
  if (b.action === 'reverse_event') {
    const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 240) : '';
    if (!isUuid(b.id) || reason.length < 3) return json({ error: 'INVALID_INPUT' }, 400);
    const { data, error } = await ctx.admin.from('ctg_accelerate_reward_events')
      .update({ status: 'REVERSED', reversal_reason: reason, reversed_by: ctx.userId, reversed_at: new Date().toISOString() })
      .eq('id', b.id).eq('status', 'ELIGIBLE').select('id').maybeSingle();
    if (error?.message.includes('ACCELERATE_CREDIT_ALREADY_COMMITTED')) return json({ error: 'CREDIT_ALREADY_COMMITTED' }, 409);
    if (error) return json({ error: 'WRITE_FAILED' }, 503);
    if (!data) return json({ error: 'NOT_FOUND_OR_ALREADY_REVERSED' }, 404);
    await audit('reverse_accelerate_reward_event', b.id, { reason });
    return json({ ok: true });
  }
  return json({ error: 'UNKNOWN_ACTION' }, 400);
}

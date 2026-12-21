import { NextResponse } from 'next/server';
import { createAdminClient, createAuthenticatedRequestContext } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function json(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

/**
 * Shadow referral rewards: acceleration credit (COP cents) a referrer WOULD hold to speed up
 * open contracts. Nothing here is applied to a contract, wallet, investment or Rewards (CTGO) balance. Refreshing the derived facts is idempotent (one event per
 * referred person, ever) and only runs while a superadmin has switched the policy on.
 * Referred users' identities and investment details are never returned.
 */
export async function GET(request: Request) {
  const context = await createAuthenticatedRequestContext(request);
  if (!context) return json({ ok: false, code: 'UNAUTHORIZED' }, 401);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ ok: false, code: 'REWARDS_UNAVAILABLE' }, 503);

  const admin = createAdminClient();
  const policy = await admin.from('ctg_accelerate_reward_policy')
    .select('enabled, credit_cents_per_referral, max_rewarded_referrals').eq('id', true).maybeSingle();
  if (policy.error || !policy.data) return json({ ok: false, code: 'REWARDS_READ_UNAVAILABLE' }, 503);

  if (policy.data.enabled) {
    const sync = await admin.rpc('ctg_accelerate_materialize_rewards_server', { p_referrer: context.user.id });
    if (sync.error) return json({ ok: false, code: 'REWARDS_READ_UNAVAILABLE' }, 503);
  }

  // Totals are computed over ALL of this referrer's events; the history list is limited separately.
  const [eligible, reversed, history] = await Promise.all([
    admin.from('ctg_accelerate_reward_events').select('credit_cents')
      .eq('referrer_user_id', context.user.id).eq('status', 'ELIGIBLE').limit(1001),
    admin.from('ctg_accelerate_reward_events').select('id', { count: 'exact', head: true })
      .eq('referrer_user_id', context.user.id).eq('status', 'REVERSED'),
    admin.from('ctg_accelerate_reward_events').select('credit_cents, status, created_at')
      .eq('referrer_user_id', context.user.id).order('created_at', { ascending: false }).limit(50),
  ]);
  if (eligible.error || reversed.error || history.error) return json({ ok: false, code: 'REWARDS_READ_UNAVAILABLE' }, 503);
  const eligibleRows = eligible.data ?? [];
  // The policy caps rewarded referrals at 1,000; more rows means inconsistent state, so fail closed.
  if (eligibleRows.length > 1000) return json({ ok: false, code: 'REWARDS_COUNT_INVALID' }, 503);
  const reservedCents = eligibleRows.reduce((sum, r) => sum + Number(r.credit_cents), 0);
  if (!Number.isSafeInteger(reservedCents)) return json({ ok: false, code: 'REWARDS_COUNT_INVALID' }, 503);
  const rows = history.data ?? [];

  return json({
    ok: true,
    program: {
      enabled: policy.data.enabled,
      creditCentsPerReferral: policy.data.enabled ? Number(policy.data.credit_cents_per_referral) : null,
      maxRewardedReferrals: policy.data.enabled ? policy.data.max_rewarded_referrals : null,
    },
    totals: { reservedCents, rewardedReferrals: eligibleRows.length, reversed: reversed.count ?? 0 },
    events: rows.map(r => ({ creditCents: Number(r.credit_cents), status: r.status, createdAt: r.created_at })),
    // Recorded only: applying credit to an open contract needs its own approved boundary.
    credit: { status: 'pending_contract_application', cashBalanceCredits: false, principalRecoveryCredits: false, contractMaturityChanges: false },
    disclaimer: 'El crédito de aceleración aún no se aplica a ningún contrato ni a tu saldo.',
  });
}

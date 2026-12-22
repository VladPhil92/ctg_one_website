import { NextResponse } from 'next/server';
import { createAdminClient, createAuthenticatedRequestContext } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function json(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

/**
 * CTGO missions (shadow). A mission is a non-financial action verified from server-side facts.
 * Completions are recorded idempotently; no token is transferred and no wallet, ledger or contract
 * changes. Refreshing only runs while a superadmin has switched the program on.
 */
export async function GET(request: Request) {
  const context = await createAuthenticatedRequestContext(request);
  if (!context) return json({ ok: false, code: 'UNAUTHORIZED' }, 401);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ ok: false, code: 'MISSIONS_UNAVAILABLE' }, 503);

  const admin = createAdminClient();
  const program = await admin.from('ctgo_mission_program').select('enabled').eq('id', true).maybeSingle();
  if (program.error || !program.data) return json({ ok: false, code: 'MISSIONS_READ_UNAVAILABLE' }, 503);

  if (program.data.enabled) {
    const sync = await admin.rpc('ctgo_missions_materialize_server', { p_user: context.user.id });
    if (sync.error) return json({ ok: false, code: 'MISSIONS_READ_UNAVAILABLE' }, 503);
  }

  const [missions, done] = await Promise.all([
    admin.from('ctgo_missions').select('code, title, description, reward_ctgo').eq('active', true).order('sort_order').limit(50),
    admin.from('ctgo_mission_completions').select('mission_code, reward_ctgo, status, created_at')
      .eq('user_id', context.user.id).order('created_at', { ascending: false }).limit(100),
  ]);
  if (missions.error || done.error) return json({ ok: false, code: 'MISSIONS_READ_UNAVAILABLE' }, 503);
  const completions = done.data ?? [];
  const accruedCtgo = completions.filter(c => c.status === 'ACCRUED').reduce((s, c) => s + Number(c.reward_ctgo), 0);
  if (!Number.isSafeInteger(accruedCtgo)) return json({ ok: false, code: 'MISSIONS_COUNT_INVALID' }, 503);
  const byCode = new Map(completions.map(c => [c.mission_code, c]));

  return json({
    ok: true,
    program: { enabled: program.data.enabled },
    missions: program.data.enabled ? (missions.data ?? []).map(m => ({
      code: m.code, title: m.title, description: m.description, rewardCtgo: Number(m.reward_ctgo),
      status: byCode.get(m.code)?.status ?? 'OPEN',
    })) : [],
    totals: { accruedCtgo },
    // Recorded only: delivering CTGO needs its own approved payout boundary.
    delivery: { status: 'pending_payout_design', tokenTransferred: false, walletCredited: false },
    disclaimer: 'Las misiones registran lo que ganarías. Todavía no se entrega CTGO ni se acredita a ninguna cuenta.',
  });
}

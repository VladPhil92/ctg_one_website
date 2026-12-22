import { NextResponse } from 'next/server';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const [program, missions, completions] = await Promise.all([
    ctx.admin.from('ctgo_mission_program').select('enabled, budget_ctgo, version, updated_at').eq('id', true).maybeSingle(),
    ctx.admin.from('ctgo_missions').select('code, title, description, verification, reward_ctgo, active, sort_order').order('sort_order'),
    ctx.admin.from('ctgo_mission_completions').select('id, mission_code, reward_ctgo, status, program_version, created_at, reversal_reason')
      .order('created_at', { ascending: false }).limit(100),
  ]);
  if (program.error || !program.data || missions.error || completions.error) return json({ error: 'READ_FAILED' }, 503);
  return json({ program: program.data, missions: missions.data, completions: completions.data });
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
    ctx.admin.from('admin_audit_log').insert({ admin_id: ctx.userId, action, target_table: 'ctgo_missions', target_id: id, details });

  if (b.action === 'set_program') {
    const budget = b.budgetCtgo;
    if (typeof b.enabled !== 'boolean' || !Number.isSafeInteger(budget) || (budget as number) < 0 || (budget as number) > 1_000_000_000
        || (b.enabled && (budget as number) <= 0)) return json({ error: 'INVALID_INPUT' }, 400);
    const { data, error } = await ctx.admin.from('ctgo_mission_program')
      .update({ enabled: b.enabled, budget_ctgo: budget, updated_by: ctx.userId }).eq('id', true).select('version').single();
    if (error || !data) return json({ error: 'WRITE_FAILED' }, 503);
    await audit('set_ctgo_mission_program', ctx.userId, { enabled: b.enabled, budget_ctgo: budget, version: data.version });
    return json({ ok: true, version: data.version });
  }
  if (b.action === 'set_mission') {
    const reward = b.rewardCtgo;
    if (typeof b.code !== 'string' || !/^[a-z][a-z0-9_]{2,40}$/.test(b.code) || typeof b.active !== 'boolean'
        || !Number.isSafeInteger(reward) || (reward as number) < 0 || (reward as number) > 1_000_000
        || (b.active && (reward as number) <= 0)) return json({ error: 'INVALID_INPUT' }, 400);
    const { data, error } = await ctx.admin.from('ctgo_missions')
      .update({ reward_ctgo: reward, active: b.active }).eq('code', b.code).select('code').maybeSingle();
    if (error) return json({ error: 'WRITE_FAILED' }, 503);
    if (!data) return json({ error: 'NOT_FOUND' }, 404);
    await audit('set_ctgo_mission', b.code, { reward_ctgo: reward, active: b.active });
    return json({ ok: true });
  }
  if (b.action === 'reverse_completion') {
    const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 240) : '';
    if (!isUuid(b.id) || reason.length < 3) return json({ error: 'INVALID_INPUT' }, 400);
    const { data, error } = await ctx.admin.from('ctgo_mission_completions')
      .update({ status: 'REVERSED', reversal_reason: reason, reversed_by: ctx.userId, reversed_at: new Date().toISOString() })
      .eq('id', b.id).eq('status', 'ACCRUED').select('id').maybeSingle();
    if (error) return json({ error: 'WRITE_FAILED' }, 503);
    if (!data) return json({ error: 'NOT_FOUND_OR_ALREADY_REVERSED' }, 404);
    await audit('reverse_ctgo_mission_completion', b.id, { reason });
    return json({ ok: true });
  }
  return json({ error: 'UNKNOWN_ACTION' }, 400);
}

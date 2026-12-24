import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { ADMIN_MFA_REQUIRED_BODY, sessionHasMfa } from '@/lib/auth/admin-mfa';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 4 * 1024;
const REASON_MIN = 10;
const REASON_MAX = 500;
const AUDIT_ACTIONS = ['set_wallet_topup_single_operator_mode', 'reconcile_wallet_topup_claim'];

type Admin = ReturnType<typeof createAdminClient>;
type AdminContext = { userId: string; admin: Admin };

function json(body: unknown, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

async function requireSuperAdmin(): Promise<AdminContext | NextResponse> {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'SINGLE_OPERATOR_MODE_UNAVAILABLE' }, 503);
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: 'UNAUTHORIZED' }, 401);
  const [{ data: profile }, { data: investmentProfile }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', user.id).maybeSingle(),
  ]);
  if (profile?.role !== 'admin' || investmentProfile?.investment_role !== 'SUPER_ADMIN') {
    return json({ error: 'FORBIDDEN' }, 403);
  }
  if (!(await sessionHasMfa(supabase))) return json(ADMIN_MFA_REQUIRED_BODY, 403);
  return { userId: user.id, admin: createAdminClient() };
}

export async function GET() {
  const context = await requireSuperAdmin();
  if (context instanceof NextResponse) return context;
  const [mode, audit] = await Promise.all([
    context.admin
      .from('wallet_topup_single_operator_mode')
      .select('enabled, reason, changed_by, changed_at')
      .eq('singleton', true)
      .maybeSingle(),
    context.admin
      .from('admin_audit_log')
      .select('id, admin_id, action, details, created_at')
      .in('action', AUDIT_ACTIONS)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);
  if (mode.error || audit.error || !mode.data) return json({ error: 'SINGLE_OPERATOR_MODE_READ_FAILED' }, 503);

  const adminIds = Array.from(new Set([
    mode.data.changed_by,
    ...(audit.data ?? []).map(row => row.admin_id),
  ].filter((id): id is string => typeof id === 'string')));
  const names = new Map<string, string>();
  if (adminIds.length) {
    const { data: profiles } = await context.admin.from('profiles').select('id, email, full_name').in('id', adminIds);
    for (const p of profiles ?? []) names.set(p.id, p.full_name || p.email || p.id);
  }
  const label = (id: string | null) => (id ? names.get(id) ?? id : null);

  return json({
    mode: {
      enabled: mode.data.enabled,
      reason: mode.data.reason,
      changedAt: mode.data.changed_at,
      changedBy: label(mode.data.changed_by),
    },
    audit: (audit.data ?? []).map(row => ({
      id: row.id,
      action: row.action,
      actor: label(row.admin_id),
      details: row.details ?? {},
      createdAt: row.created_at,
    })),
  });
}

export async function POST(request: NextRequest) {
  const context = await requireSuperAdmin();
  if (context instanceof NextResponse) return context;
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
  if (!input || typeof input.enabled !== 'boolean') return json({ error: 'INVALID_REQUEST' }, 400);
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length < REASON_MIN || reason.length > REASON_MAX) return json({ error: 'REASON_REQUIRED' }, 400);

  const { data, error } = await context.admin.rpc('set_wallet_topup_single_operator_mode_server', {
    p_actor_user_id: context.userId,
    p_enabled: input.enabled,
    p_reason: reason,
  });
  if (error) {
    if (error.message.includes('ADMIN_ACTOR_FORBIDDEN')) return json({ error: 'FORBIDDEN' }, 403);
    if (error.message.includes('WALLET_TOPUP_SINGLE_OPERATOR_REASON_REQUIRED')) return json({ error: 'REASON_REQUIRED' }, 400);
    return json({ error: 'SINGLE_OPERATOR_MODE_UPDATE_FAILED' }, 503);
  }
  return json({ ok: true, result: data });
}

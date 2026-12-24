import 'server-only';
import { NextResponse } from 'next/server';
import { adminJson as json } from '@/lib/investment/pisao-admin-auth';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { ADMIN_MFA_REQUIRED_BODY, sessionHasMfa } from '@/lib/auth/admin-mfa';

type AdminClient = ReturnType<typeof createAdminClient>;

// Closed list, mirrored by the CHECK constraint on admin_approval_requests.
export const DUAL_APPROVAL_ACTIONS = ['PISAO_CONFIRM_PAYMENT', 'PISAO_PAY_INSTALLMENT', 'PISAO_SETTINGS'] as const;
export type DualApprovalAction = (typeof DUAL_APPROVAL_ACTIONS)[number];
// PISAO_SETTINGS has no row to point at, so it uses this fixed identifier.
export const PISAO_SETTINGS_TARGET = '00000000-0000-0000-0000-000000000189';

export const isApprovalAction = (v: unknown): v is DualApprovalAction => (DUAL_APPROVAL_ACTIONS as readonly string[]).includes(v as string);

/**
 * Enforces the optional second-person approval for one sensitive operation.
 * Returns null when the caller may proceed. Fail-closed: if the gate cannot be read, the operation is refused.
 * With the gate OFF (the default) this is a no-op and existing behaviour is unchanged.
 */
export async function enforceDualApproval(
  admin: AdminClient, actorId: string,
  op: { action: DualApprovalAction; target: string; payload: Record<string, unknown>; approvalId: unknown },
): Promise<NextResponse | null> {
  const { data: gate, error } = await admin.from('admin_dual_approval_gate').select('enabled').eq('singleton', true).maybeSingle();
  if (error || !gate) return json({ error: 'APPROVAL_GATE_UNAVAILABLE' }, 503);
  if (!gate.enabled) return null;
  if (typeof op.approvalId !== 'string' || !/^[0-9a-f-]{36}$/i.test(op.approvalId)) return json({ error: 'APPROVAL_REQUIRED' }, 409);
  const { error: consumeError } = await admin.rpc('consume_admin_approval_server', {
    p_actor_user_id: actorId, p_request_id: op.approvalId, p_action: op.action, p_target: op.target, p_payload: op.payload,
  });
  if (consumeError) return json({ error: consumeError.message.includes('APPROVAL_INVALID') ? 'APPROVAL_INVALID' : 'APPROVAL_GATE_UNAVAILABLE' }, consumeError.message.includes('APPROVAL_INVALID') ? 409 : 503);
  return null;
}

// SUPER_ADMIN or FINANCE_ADMIN: the two roles that may decide a request. The SQL functions re-verify independently.
export async function requireApprover(): Promise<{ userId: string; role: 'SUPER_ADMIN' | 'FINANCE_ADMIN'; admin: AdminClient } | NextResponse> {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: 'UNAUTHORIZED' }, 401);
  const [{ data: profile }, { data: ip }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', user.id).maybeSingle(),
  ]);
  const role = ip?.investment_role;
  if (profile?.role !== 'admin' || (role !== 'SUPER_ADMIN' && role !== 'FINANCE_ADMIN')) return json({ error: 'FORBIDDEN' }, 403);
  if (!(await sessionHasMfa(supabase))) return json(ADMIN_MFA_REQUIRED_BODY, 403);
  return { userId: user.id, role, admin: createAdminClient() };
}

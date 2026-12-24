import { NextResponse } from 'next/server';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { ADMIN_MFA_REQUIRED_BODY, sessionHasMfa } from '@/lib/auth/admin-mfa';

export const adminJson = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

// Server-side SUPER_ADMIN gate; the SQL functions re-verify the actor independently.
export async function requireSuperAdmin(): Promise<{ userId: string; admin: ReturnType<typeof createAdminClient> } | NextResponse> {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return adminJson({ error: 'UNAVAILABLE' }, 503);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return adminJson({ error: 'UNAUTHORIZED' }, 401);
  const [{ data: profile }, { data: investmentProfile }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', user.id).maybeSingle(),
  ]);
  if (profile?.role !== 'admin' || investmentProfile?.investment_role !== 'SUPER_ADMIN') return adminJson({ error: 'FORBIDDEN' }, 403);
  if (!(await sessionHasMfa(supabase))) return adminJson(ADMIN_MFA_REQUIRED_BODY, 403);
  return { userId: user.id, admin: createAdminClient() };
}

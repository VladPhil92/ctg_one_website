import { NextResponse } from 'next/server';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { logger } from '@/lib/observability/logger';

export const dynamic = 'force-dynamic';

// Upper bound for the roster. If the user base outgrows it, the response is
// flagged as truncated instead of silently returning an unbounded read.
const ROSTER_LIMIT = 500;

type EmbeddedInvestmentProfile = { investment_role: string | null; kyc_status: string | null };
type RosterProfile = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: string | null;
  created_at: string;
  investment_participant_profiles: EmbeddedInvestmentProfile | EmbeddedInvestmentProfile[] | null;
};

function noStoreJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * SUPER_ADMIN-only role roster.
 *
 * `list_investment_role_assignments` is EXECUTE-granted to service_role only
 * (migration 0144), so the browser can no longer call it. The caller is
 * authorized here against database roles using the authenticated SSR session;
 * the roster is then read with the service-role client, which never reaches
 * browser code. Role mutations do not go through this route: they use the
 * step-up/MFA-gated financial-control boundary (`role.set`).
 */
export async function GET() {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return noStoreJson({ error: 'Role administration unavailable' }, 503);
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return noStoreJson({ error: 'No autenticado' }, 401);

  const [profile, investment] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', user.id).maybeSingle(),
  ]);
  if (profile.error || investment.error) {
    logger.error('role_roster_authorization_unavailable', { userId: user.id });
    return noStoreJson({ error: 'Authorization check unavailable' }, 503);
  }
  if (profile.data?.role !== 'admin' || investment.data?.investment_role !== 'SUPER_ADMIN') {
    logger.warn('role_roster_access_denied', { userId: user.id });
    return noStoreJson({ error: 'No autorizado' }, 403);
  }

  const { data, error } = await createAdminClient()
    .from('profiles')
    .select('id, email, full_name, role, created_at, investment_participant_profiles(investment_role, kyc_status)')
    .order('created_at', { ascending: false })
    .limit(ROSTER_LIMIT)
    .returns<RosterProfile[]>();

  if (error) {
    logger.error('role_roster_read_failed', { userId: user.id, code: error.code });
    return noStoreJson({ error: 'No fue posible cargar los roles.' }, 500);
  }

  const rows = (data ?? []).map((row) => {
    const embedded = Array.isArray(row.investment_participant_profiles)
      ? row.investment_participant_profiles[0]
      : row.investment_participant_profiles;
    return {
      user_id: row.id,
      email: row.email ?? '',
      full_name: row.full_name,
      global_role: row.role ?? 'user',
      investment_role: embedded?.investment_role ?? 'PARTICIPANT',
      investment_kyc_status: embedded?.kyc_status ?? 'NOT_STARTED',
      created_at: row.created_at,
    };
  });

  return noStoreJson({ rows, truncated: rows.length >= ROSTER_LIMIT });
}

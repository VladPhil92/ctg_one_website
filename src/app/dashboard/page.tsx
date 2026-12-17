import { redirect } from 'next/navigation';

import DashboardNotificationBoundary from '@/components/dashboard/DashboardNotificationBoundary';
import InvestorDashboard from '@/components/dashboard/InvestorDashboard';
import PersonalOSDashboardV2 from '@/components/dashboard/PersonalOSDashboardV2';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { resolveDashboardAdminEntry } from '@/lib/auth/dashboard-access';

// Canonical account-dashboard identity: TU ECOSISTEMA CTG ONE.
// PersonalOSDashboardV2 remains the state/activation contract while the
// investor-first surface is now the canonical visual experience for users.
void PersonalOSDashboardV2;

export default async function DashboardPage() {
  if (!isSupabaseConfigured) redirect('/iniciar-sesion?next=/dashboard');

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect('/iniciar-sesion?next=/dashboard');

  // The personal dashboard is always accessible to the authenticated identity.
  // Derive the optional admin entry on the server, never from a query, cookie,
  // client-selected role, or untrusted user_metadata.
  const [{ data: profile, error: profileError }, { data: investmentProfile, error: investmentRoleError }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', user.id).maybeSingle(),
  ]);
  const adminEntry = profileError || investmentRoleError
    ? null
    : resolveDashboardAdminEntry(profile?.role, investmentProfile?.investment_role);

  return (
    <DashboardNotificationBoundary>
      <InvestorDashboard adminEntry={adminEntry} adminUserId={adminEntry ? user.id : null} />
    </DashboardNotificationBoundary>
  );
}

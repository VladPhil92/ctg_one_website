import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { PrivateFinancingPanel } from './PrivateFinancingPanel';

export const dynamic = 'force-dynamic';

export default async function PrivateFinancingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/iniciar-sesion');
  const { data: profile } = await supabase.from('investment_participant_profiles')
    .select('investment_role').eq('user_id', user.id).maybeSingle();
  if (profile?.investment_role !== 'SUPER_ADMIN') redirect('/admin');
  return <PrivateFinancingPanel />;
}

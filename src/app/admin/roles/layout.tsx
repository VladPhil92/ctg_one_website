import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export default async function RolesLayout({ children }: { children: ReactNode }) {
  if (!isSupabaseConfigured) redirect('/');
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect('/iniciar-sesion?next=/admin/roles');
  const [profile, investment] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', user.id).maybeSingle(),
  ]);
  if (profile.error || profile.data?.role !== 'admin') redirect('/dashboard');
  if (investment.error || investment.data?.investment_role !== 'SUPER_ADMIN') redirect('/admin');
  return children;
}

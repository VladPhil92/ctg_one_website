import { redirect } from 'next/navigation';
import { AdminPageHeader } from '@/components/admin/AdminPageUi';
import { createClient } from '@/lib/supabase/server';
import { FinanceMfaPanel } from './FinanceMfaPanel';

export default async function FinanceMfaSecurityPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/iniciar-sesion');

  const { data: investmentProfile } = await supabase
    .from('investment_participant_profiles')
    .select('investment_role')
    .eq('user_id', user.id)
    .maybeSingle();

  const investmentRole = investmentProfile?.investment_role ?? null;
  if (investmentRole !== 'SUPER_ADMIN' && investmentRole !== 'FINANCE_ADMIN') {
    redirect('/admin');
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <AdminPageHeader href="/admin/security/mfa" title="Autenticación multifactor" description="Finance OS exige AAL2 antes de cualquier operación financiera privilegiada. Si todavía no tienes un factor TOTP, debes enrolarlo aquí; si ya existe, completa el desafío para elevar la sesión. El QR y el secreto de enrolamiento permanecen entre este navegador y Supabase Auth; CTG One no los registra en sus endpoints, logs ni journal financiero." />

      <FinanceMfaPanel />
    </section>
  );
}

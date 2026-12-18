import { redirect } from 'next/navigation';
import { verifiedAccount } from '@/lib/auth/account-security';
import { canAccessIdentityReview } from '@/lib/auth/identity-review-access';
import { ReviewerMfa } from '@/components/security/ReviewerMfa';

export default async function ReviewerMfaPage() {
  const account = await verifiedAccount(false);
  if (!account) redirect('/iniciar-sesion?next=%2Fdashboard%2Fsecurity%2Fidentity-review');
  const [admin, role] = await Promise.all([
    account.client.rpc('is_admin'), account.client.rpc('get_investment_role'),
  ]);
  if (admin.error || admin.data !== true || role.error || !canAccessIdentityReview(role.data)) redirect('/dashboard');
  return <main className="mx-auto max-w-lg space-y-4 p-6">
    <h1 className="text-2xl font-bold">Segundo factor para revisión de identidad</h1>
    <p>Configure su aplicación autenticadora o confirme el código de un factor existente.</p>
    <ReviewerMfa />
  </main>;
}

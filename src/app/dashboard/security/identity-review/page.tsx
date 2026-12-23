import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { verifiedAccount } from '@/lib/auth/account-security';
import { canAccessIdentityReview } from '@/lib/auth/identity-review-access';
import { ReviewerMfa } from '@/components/security/ReviewerMfa';
import styles from '@/components/dashboard/AreaPage.module.css';

export const metadata = { title: 'Segundo factor de revisión | CTG One', robots: { index: false, follow: false } };

export default async function ReviewerMfaPage() {
  const account = await verifiedAccount(false);
  if (!account) redirect('/iniciar-sesion?next=%2Fdashboard%2Fsecurity%2Fidentity-review');
  const [admin, role] = await Promise.all([
    account.client.rpc('is_admin'), account.client.rpc('get_investment_role'),
  ]);
  if (admin.error || admin.data !== true || role.error || !canAccessIdentityReview(role.data)) redirect('/dashboard');
  return <main data-area="identity" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard" prefetch={false} className="mb-5 inline-flex min-h-11 items-center gap-2 text-[rgb(var(--area-rgb))]">
        <ArrowLeft size={18} aria-hidden="true" /> Volver al inicio
      </Link>
      <header className={`${styles.hero} ${styles.rise} mb-6 p-6`}>
        <span className={`${styles.heroBadge} mb-3`}><ShieldCheck size={22} aria-hidden="true" /></span>
        <h1 className="font-outfit text-3xl font-semibold">Segundo factor para revisión de identidad</h1>
        <p className="mt-2 text-white/70">Configure su aplicación autenticadora o confirme el código de un factor existente.</p>
      </header>
      <ReviewerMfa />
    </div>
  </main>;
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/supabase/server';
import { identityRecoveryReviewer } from '@/lib/auth/identity-recovery';
import { UnverifiedAccountsPanel } from '@/components/admin/UnverifiedAccountsPanel';

export default async function UnverifiedAccountsPage() {
  if (!isSupabaseConfigured) redirect('/');
  // Same gate as the KYC queue: authorized role plus an active second factor.
  if (!(await identityRecoveryReviewer())) redirect('/dashboard/security/identity-review');
  return <div>
    <div className="mb-8">
      <h1 className="text-3xl font-outfit font-bold text-white">Usuarios sin documento</h1>
      <Link className="text-accent underline" href="/admin/usuarios">Volver a usuarios</Link>
    </div>
    <UnverifiedAccountsPanel />
  </div>;
}

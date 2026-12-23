import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { CanonicalFinancialHistory } from '@/components/dashboard/CanonicalFinancialHistory';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import styles from '@/components/dashboard/AreaPage.module.css';

export const metadata = { title: 'Historial | CTG One', robots: { index: false, follow: false } };

export default async function HistoryPage() {
  if (!isSupabaseConfigured) redirect('/iniciar-sesion?next=/dashboard/historial');
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect('/iniciar-sesion?next=/dashboard/historial');
  return <main data-area="money" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
    <div className="mx-auto max-w-5xl">
      <Link href="/dashboard" className="mb-5 inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><ArrowLeft size={18} /> Volver al inicio</Link>
      <CanonicalFinancialHistory key={user.id} userId={user.id} />
    </div>
  </main>;
}

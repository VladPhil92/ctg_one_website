import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { InterestRequestsList } from '@/components/dashboard/InterestRequestsList';
import styles from '@/components/dashboard/AreaPage.module.css';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis solicitudes de inversión | CTG One', robots: { index: false, follow: false } };

export default async function InterestRequestsPage() {
  if (!isSupabaseConfigured) redirect('/iniciar-sesion?next=/dashboard/invertir/solicitudes');
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect('/iniciar-sesion?next=/dashboard/invertir/solicitudes');
  return <main data-area="invest" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/invertir" prefetch={false} className="mb-5 inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><ArrowLeft size={18} aria-hidden="true" /> Todas las modalidades</Link>
      <InterestRequestsList key={user.id} ownerId={user.id} />
    </div>
  </main>;
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { DashboardNotificationInbox } from '@/components/dashboard/DashboardNotificationInbox';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import styles from '@/components/dashboard/AreaPage.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notificaciones | CTG One', robots: { index: false, follow: false } };

export default async function NotificationsPage() {
  if (!isSupabaseConfigured) redirect('/iniciar-sesion?next=/dashboard/notificaciones');
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/iniciar-sesion?next=/dashboard/notificaciones');
  return <main data-area="invest" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard" prefetch={false} className="mb-5 inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><ArrowLeft size={18} /> Volver al panel</Link>
      <div className={styles.rise}><DashboardNotificationInbox userId={user.id} expanded /></div>
    </div>
  </main>;
}

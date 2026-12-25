import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ActivityCenterPage } from '@/components/dashboard/ActivityCenterPage';
import { parseActivityAreaParam } from '@/lib/account/activity-center';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import styles from '@/components/dashboard/AreaPage.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Actividad | CTG One', robots: { index: false, follow: false } };

export default async function ActivityPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const params = (await searchParams) ?? {};
  const area = parseActivityAreaParam(params.area);
  const fromEmail = params.origen === 'correo';
  const nextPath = fromEmail ? `/dashboard/actividad?origen=correo${area ? `&area=${area}` : ''}` : '/dashboard/actividad';
  if (!isSupabaseConfigured) redirect(`/iniciar-sesion?next=${encodeURIComponent(nextPath)}`);
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect(`/iniciar-sesion?next=${encodeURIComponent(nextPath)}`);
  return <main data-area="invest" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard" className="mb-5 inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><ArrowLeft size={18} aria-hidden="true" /> Volver al inicio</Link>
      <div className={styles.rise}><ActivityCenterPage key={user.id} userId={user.id} initialArea={area} fromEmail={fromEmail} /></div>
    </div>
  </main>;
}

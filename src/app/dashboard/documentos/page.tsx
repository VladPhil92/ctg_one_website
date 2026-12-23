import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { AccountDocumentCenter } from '@/components/dashboard/AccountDocumentCenter';
import styles from '@/components/dashboard/AreaPage.module.css';

export const metadata = { title: 'Mis documentos | CTG One', robots: { index: false, follow: false } };

export default async function DocumentsPage() {
  if (!isSupabaseConfigured) redirect('/iniciar-sesion?next=/dashboard/documentos');
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect('/iniciar-sesion?next=/dashboard/documentos');
  return <main data-area="identity" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
    <div className="mx-auto max-w-5xl">
      <Link href="/dashboard" prefetch={false} className="mb-5 inline-flex min-h-11 items-center gap-2 text-[#e3b653]"><ArrowLeft size={18} aria-hidden="true" /> Volver al inicio</Link>
      <AccountDocumentCenter ownerId={user.id} />
    </div>
  </main>;
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { InvestmentRoutes } from '@/components/dashboard/InvestmentRoutes';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export const metadata = { title: 'Invertir | CTG One', robots: { index: false, follow: false } };

export default async function InvestmentDirectoryPage() {
  if (!isSupabaseConfigured) redirect('/iniciar-sesion?next=/dashboard/invertir');
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect('/iniciar-sesion?next=/dashboard/invertir');
  return (
    <main className="min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><ArrowLeft size={18} /> Volver al inicio</Link>
        <h1 className="mb-8 mt-5 font-outfit text-4xl font-semibold">Invertir</h1>
        <InvestmentRoutes />
      </div>
    </main>
  );
}

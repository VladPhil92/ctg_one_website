import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { DashboardPortfolio } from '@/components/dashboard/DashboardPortfolio';

export const metadata = { title: 'Mi portafolio | CTG One', robots: { index: false, follow: false } };

export default async function PortfolioPage() {
  if (!isSupabaseConfigured) redirect('/iniciar-sesion?next=/dashboard/portafolio');
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect('/iniciar-sesion?next=/dashboard/portafolio');
  return <main className="min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8">
    <div className="mx-auto max-w-5xl">
      <Link href="/dashboard" prefetch={false} className="mb-5 inline-flex min-h-11 items-center gap-2 text-[#e3b653]"><ArrowLeft size={18} aria-hidden="true" /> Volver al inicio</Link>
      <DashboardPortfolio ownerId={user.id} />
    </div>
  </main>;
}

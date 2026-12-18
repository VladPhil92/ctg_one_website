import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { investmentRoutes } from '@/components/dashboard/InvestmentRoutes';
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
        <h1 className="mt-5 font-outfit text-4xl font-semibold">Invertir</h1>
        <p className="mt-2 text-white/65">Elige una modalidad y consulta sus condiciones.</p>
        <div className="mt-8 space-y-4">
          {investmentRoutes.map(({ id, title, description, icon: Icon }) => (
            <section key={id} id={id} className="scroll-mt-4 rounded-2xl border border-white/10 bg-[#101315] p-5 sm:p-6">
              <div className="flex items-start gap-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#e3b653]/10 text-[#e3b653]"><Icon size={22} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h2 className="font-outfit text-xl font-semibold">{title}</h2>
                  <p className="mt-2 text-sm leading-6 text-white/70">{description}</p>
                  {id === 'acciones' && <>
                    <p className="mt-3 text-sm leading-6 text-white/60">La disponibilidad, el emisor y los derechos de cada paquete deben confirmarse antes de adquirirlo.</p>
                    <Link href="/contact" className="mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-[#e3b653]">Consultar paquetes <ArrowRight size={16} /></Link>
                  </>}
                  {id === 'franquicias' && <>
                    <ul className="mt-3 space-y-1 text-sm text-white/75"><li>PISÁO La Casa del Patacón</li><li>CTG Craft Beer Pub</li></ul>
                    <Link href="/contact" className="mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-[#e3b653]">Consultar franquicias <ArrowRight size={16} /></Link>
                  </>}
                  {id === 'financiamiento' && <>
                    <p className="mt-3 text-sm leading-6 text-white/60">Plazos propuestos de 6, 12, 24, 36, 48 y 60 meses. La tasa propuesta es del 3 % mensual. La devolución del capital se contempla durante los tres últimos meses.</p>
                    <p className="mt-2 text-sm leading-6 text-amber-200">Disponibilidad sujeta a revisión jurídica y contractual. Esta sección no recibe depósitos.</p>
                    <Link href="/contact" className="mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-[#e3b653]">Consultar condiciones <ArrowRight size={16} /></Link>
                  </>}
                  {id === 'lotes' && <>
                    <p className="mt-3 text-sm leading-6 text-white/60">La participación en lotes de producción tiene condiciones propias y no constituye una compra de acciones.</p>
                    <Link href="/inversion/lotes" className="mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-[#e3b653]">Ver lotes publicados <ArrowRight size={16} /></Link>
                  </>}
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

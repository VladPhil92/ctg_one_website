import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, Mail, ShieldCheck } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { commercialFiches, inquirySubject, isCommercialMode } from '@/lib/investment/commercial-fiches';
import { CONTACT } from '@/data/content';
import { parseFinancingSelection } from '@/lib/investment/private-financing';
import { PrivateFinancingSimulator } from '@/components/investment/PrivateFinancingSimulator';
import { ShareOfferingCatalog } from '@/components/dashboard/ShareOfferingCatalog';
import { InterestRequestForm } from '@/components/dashboard/InterestRequestForm';
import { PisaoLoanFlow } from '@/components/dashboard/PisaoLoanFlow';
import { PisaoPhotoGallery } from '@/components/pisao/PisaoPhotos';
import styles from '@/components/dashboard/AreaPage.module.css';
import { FinancingInterestRequest } from '@/components/dashboard/FinancingInterestRequest';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Detalle de inversión | CTG One', robots: { index: false, follow: false } };

export default async function CommercialFichePage({ params, searchParams }: { params: Promise<{ modalidad: string }>; searchParams: Promise<{ monto?: string; plazo?: string }> }) {
  const { modalidad } = await params;
  if (!isCommercialMode(modalidad)) notFound();
  if (!isSupabaseConfigured) redirect(`/iniciar-sesion?next=/dashboard/invertir/${modalidad}`);
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect(`/iniciar-sesion?next=/dashboard/invertir/${modalidad}`);
  const fiche = commercialFiches[modalidad];
  const selection = modalidad === 'financiamiento' ? await searchParams : {};
  const initial = parseFinancingSelection(selection.monto, selection.plazo);
  function inquiry(option?: string) {
    const subject = inquirySubject(fiche.title, option);
    const body = `Hola, quisiera conocer las condiciones y disponibilidad de ${option ?? fiche.title}.`;
    return `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  return (
    <main data-area="invest" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/dashboard/invertir" className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><ArrowLeft size={18} /> Todas las modalidades</Link>
          <Link href="/dashboard/invertir/solicitudes" prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]">Mis solicitudes</Link>
        </div>
        <header className={`${styles.hero} ${styles.rise} mt-5 p-6 sm:p-8`}><h1 className="font-outfit text-3xl font-semibold sm:text-4xl">{fiche.title}</h1>
        <p className="mt-3 text-base leading-7 text-white/70">{fiche.summary}</p></header>
        {modalidad === 'financiamiento' && <PisaoPhotoGallery className="mt-7" />}
        {modalidad === 'financiamiento' && <div className="mt-7"><PrivateFinancingSimulator inPanel initialAmount={initial?.amount} initialTerm={initial?.term} /></div>}
        {modalidad === 'financiamiento' && <PisaoLoanFlow initialAmount={initial?.amount} initialTerm={initial?.term} />}
        {modalidad === 'acciones' ? <>
          <ShareOfferingCatalog email={CONTACT.email} />
          <p className="mt-4 text-sm leading-6 text-white/60">Los porcentajes máximos corresponden a la oferta anunciada. La disponibilidad restante y las condiciones se confirman antes de contratar. Registrar una solicitud no realiza un cobro ni una reserva; puedes seguirla en Mis solicitudes.</p>
        </> : modalidad !== 'financiamiento' && <section className={`${styles.card} mt-7 p-5 sm:p-6`}>
          <h2 className="font-outfit text-xl font-semibold">{modalidad === 'franquicias' ? 'Marcas' : 'Sectores'}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {fiche.options.map((option) => (
              <div key={option} className="rounded-xl border border-white/10 p-4">
                <h3 className="font-semibold">{option}</h3>
                <InterestRequestForm modality="franquicias" label="Registrar solicitud" selection={{ offering: option }} />
                <a href={inquiry(option)} className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]"><Mail size={16} /> O consultar por correo<span className="sr-only"> sobre {option}</span></a>
              </div>
            ))}
          </div>
        </section>}
        <section className={`${styles.card} mt-5 p-5 sm:p-6`}>
          <h2 className="flex items-center gap-2 font-outfit text-xl font-semibold"><ShieldCheck size={20} className="text-[#e3b653]" /> {modalidad === 'acciones' ? 'Condiciones de la participación' : 'Condiciones del mutuo'}</h2>
          <p className="mt-3 text-sm leading-6 text-white/70">{fiche.details}</p>
          {modalidad === 'financiamiento' && <p className="mt-3 text-sm leading-6 text-white/70">Los fondos del mutuo se pagan directamente a Grupo PISÁO; la plataforma no los recibe ni administra. Las condiciones y riesgos completos constan en el contrato que leerás antes de firmar.</p>}
          {modalidad !== 'acciones' && <><a href={inquiry()} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#e3b653] px-5 text-sm font-bold text-[#171207]"><Mail size={17} /> {fiche.action}</a>
          <p className="mt-2 text-xs text-white/55">Se abrirá tu aplicación de correo para enviar la consulta.</p></>}
        </section>
      </div>
    </main>
  );
}

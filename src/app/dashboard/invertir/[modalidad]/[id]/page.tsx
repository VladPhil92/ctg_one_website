import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { getOfferingInfo, infoSections, isSafeDocumentHref, mergePublishedProfile } from '@/lib/investment/share-offering-info';
import { OfferingGallery } from '@/components/dashboard/OfferingGallery';
import styles from '@/components/dashboard/AreaPage.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Información de la oferta | CTG One', robots: { index: false, follow: false } };

const cop = (n: number) => `COP ${n.toLocaleString('es-CO')}`;
const Pending = () => <p className="mt-3 text-sm text-white/60">Pendiente de publicar. Te avisaremos cuando esté disponible.</p>;

export default async function ShareOfferingInfoPage({ params }: { params: Promise<{ modalidad: string; id: string }> }) {
  const { modalidad, id } = await params;
  if (modalidad !== 'acciones') notFound();
  const found = getOfferingInfo(id);
  if (!found) notFound();
  const next = `/dashboard/invertir/acciones/${id}`;
  if (!isSupabaseConfigured) redirect(`/iniciar-sesion?next=${next}`);
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect(`/iniciar-sesion?next=${next}`);

  // Solo lo que el superadmin publicó reemplaza el "Pendiente de publicar". Si la lectura falla se muestran los valores del código.
  let published: unknown = null;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { data } = await createAdminClient().from('share_offering_profiles').select('published').eq('offering_id', id).maybeSingle();
    published = data?.published ?? null;
  }
  const { offer } = found;
  const info = mergePublishedProfile(found.info, published);
  const { showSales, showProjection } = infoSections(info);
  const buyHref = `/dashboard/invertir/acciones#oferta-${offer.id}`;

  return (
    <main data-area="invest" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
      <div className="mx-auto max-w-3xl">
        <Link href={buyHref} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><ArrowLeft size={18} /> Volver a las ofertas</Link>
        <header className={`${styles.hero} ${styles.rise} mt-5 p-6 sm:p-8`}>
          <h1 className="font-outfit text-3xl font-semibold sm:text-4xl">{offer.name}</h1>
          <p className="mt-2 text-base text-white/70">{offer.location}</p>
          <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-white/60">Precio por 1 %</dt><dd className="mt-1 font-semibold">{cop(offer.pricePerPercentCOP)}</dd></div>
            <div><dt className="text-white/60">Oferta máxima</dt><dd className="mt-1 font-semibold">{offer.maxPercent} %</dd></div>
          </dl>
          <Link href={buyHref} className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-[#e3b653] px-5 text-sm font-bold text-[#171207]">Participar en utilidades</Link>
          <p className="mt-3 text-xs leading-5 text-white/60">Elige el porcentaje de utilidades en la oferta y registra tu solicitud o reserva. Es un derecho económico a un porcentaje de las utilidades: no te hace socio ni accionista.</p>
        </header>

        <div className="mt-6"><OfferingGallery offeringId={offer.id} /></div>

        <section className={`${styles.card} mt-5 p-5 sm:p-6`}>
          <h2 className="font-outfit text-xl font-semibold">Sociedad responsable</h2>
          {info.issuerLegalName ? <p className="mt-3 text-sm text-white/80">{info.issuerLegalName}</p> : <Pending />}
        </section>

        <section className={`${styles.card} mt-5 p-5 sm:p-6`}>
          <h2 className="flex items-center gap-2 font-outfit text-xl font-semibold"><FileText size={20} className="text-[#e3b653]" /> Documentos legales</h2>
          {info.documents.length ? <ul className="mt-3 space-y-2 text-sm">
            {info.documents.filter(d => isSafeDocumentHref(d.href)).map(d => <li key={d.href}>
              <a href={d.href} target="_blank" rel="noopener noreferrer" className="text-[#e3b653] underline">{d.label}</a>
              <span className="text-white/60"> · vigente a {d.asOf}</span></li>)}
          </ul> : <Pending />}
        </section>

        <section className={`${styles.card} mt-5 p-5 sm:p-6`}>
          <h2 className="font-outfit text-xl font-semibold">Valoración</h2>
          {info.valuation ? <div className="mt-3 text-sm text-white/80">
            <p className="font-outfit text-2xl font-semibold text-white">{cop(info.valuation.amountCop)}</p>
            <p className="mt-2">{info.valuation.basis}</p>
            <p className="mt-1 text-white/60">Con corte a {info.valuation.asOf}</p></div> : <Pending />}
        </section>

        {showSales && <section className={`${styles.card} mt-5 p-5 sm:p-6`}>
          <h2 className="font-outfit text-xl font-semibold">Rendimiento de ventas</h2>
          {info.sales.length ? <dl className="mt-3 grid gap-3 sm:grid-cols-2 text-sm">
            {info.sales.map(s => <div key={s.label}><dt className="text-white/60">{s.label}</dt><dd className="mt-1 font-semibold">{s.value}</dd><dd className="text-xs text-white/60">Corte {s.asOf}</dd></div>)}
          </dl> : <Pending />}
        </section>}

        {showProjection && <section className={`${styles.card} mt-5 p-5 sm:p-6`}>
          <h2 className="font-outfit text-xl font-semibold">Proyecciones</h2>
          {info.projection ? <div className="mt-3 text-sm text-white/80">
            <p>{info.projection.assumptions}</p>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">{info.projection.figures.map(f => <div key={f.label}><dt className="text-white/60">{f.label}</dt><dd className="mt-1 font-semibold">{f.value}</dd></div>)}</dl>
            <p className="mt-3 text-xs text-white/60">Estimaciones a {info.projection.asOf}. Son supuestos, no una promesa de rentabilidad.</p></div> : <Pending />}
        </section>}

        {info.stage === null && <p className="mt-5 text-sm text-white/60">Aún no hemos publicado si este negocio está en operación o en desarrollo; por eso no mostramos ventas ni proyecciones.</p>}

        <section className={`${styles.card} mt-5 p-5 sm:p-6`}>
          <h2 className="flex items-center gap-2 font-outfit text-xl font-semibold"><ShieldCheck size={20} className="text-[#e3b653]" /> Riesgos</h2>
          <p className="mt-3 text-sm leading-6 text-white/70">Participar en utilidades implica riesgo de pérdida total o parcial del capital, liquidez limitada y restricciones de cesión; el pago de utilidades depende de los resultados del negocio. Esta información es de referencia, no es una oferta pública ni una promesa de rentabilidad, y las cifras publicadas corresponden a la fecha de corte indicada.</p>
        </section>
      </div>
    </main>
  );
}

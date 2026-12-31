'use client';

import { useState } from 'react';
import { ArrowUpRight, Building2, FileText, Beer, Handshake, ShieldCheck } from 'lucide-react';
import { shareOfferings } from '@/lib/investment/share-offerings';
import { offeringGalleries } from '@/lib/investment/offering-galleries';
import previewSources from '@/lib/investment/public-share-previews.json';
import { useLanguage } from '@/contexts/LanguageContext';
import { FadeInSection } from '@/components/ui/FadeInSection';
import styles from './HomeExperience.module.css';

// Pre-rendered WebP previews load directly from public assets on mobile and
// desktop, independently of the server-side image optimizer.
function PublicSharePreview({ id, alt }: { id: string; alt: string }) {
  const [stage, setStage] = useState<'preview' | 'original' | 'unavailable'>('preview');
  const source = (previewSources as Record<string, string>)[id];
  const base = `/images/share-previews/${id}`;

  if (!source || stage === 'unavailable') {
    return <div className="grid h-full place-items-center text-sm text-white/65" role="img" aria-label={alt}>
      <span>CTG One</span>
    </div>;
  }

  return (
    <picture>
      {stage === 'preview' && <source
        srcSet={`${base}-640.webp 640w, ${base}-1200.webp 1200w`}
        sizes="(max-width: 639px) 30vw, (max-width: 1023px) 46vw, 32vw"
        type="image/webp" />}
      {/* These are pre-sized local assets, so the browser can load them directly. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={stage === 'preview' ? `${base}-640.webp` : source} alt={alt}
        width={640} height={400} loading="lazy" decoding="async"
        onError={() => setStage(stage === 'preview' ? 'original' : 'unavailable')}
        className="absolute inset-0 h-full w-full object-contain" />
    </picture>
  );
}

// Public informational summaries only. Financial terms, issuer documents and actions
// stay in the authenticated offering catalog. No operating status is inferred.
const summaries: Record<(typeof shareOfferings)[number]['id'], readonly [string, string, string, string]> = {
  'pisao-mall-plaza': ['Gastronomía', 'Dining', 'Propuesta gastronómica alrededor del patacón en Cartagena.', 'A Cartagena dining concept centered on the patacón.'],
  'pisao-bocagrande': ['Gastronomía', 'Dining', 'Concepto PISÁO Gastrobar en Bocagrande.', 'PISÁO Gastrobar concept in Bocagrande.'],
  'ctg-pub-sincelejo': ['Bebidas y gastronomía', 'Beverages and dining', 'Concepto de pub y cerveza artesanal CTG en Sincelejo.', 'CTG craft beer and pub concept in Sincelejo.'],
  'ctg-suites-floridablanca': ['Hospitalidad', 'Hospitality', 'Propuesta de alojamiento en Cañaveral.', 'Accommodation offering in Cañaveral.'],
  'worldmakers': ['Tecnología', 'Technology', 'Proyecto de videojuego educativo de exploración, construcción y ciencia.', 'Educational game project combining exploration, building and science.'],
  'big-day-tota': ['Hospitalidad', 'Hospitality', 'Propuesta hotelera junto al Lago de Tota, Boyacá.', 'Hotel concept by Lake Tota, Boyacá.'],
};

const paths = [
  { icon: Building2, href: '#oportunidades-societarias', es: 'Participación en utilidades', en: 'Profit participation', descriptionEs: 'Derechos económicos según el contrato de cada negocio.', descriptionEn: 'Economic rights defined in each business agreement.', actionEs: 'Comparar negocios', actionEn: 'Compare businesses' },
  { icon: Handshake, href: '#financiamiento-privado', es: 'Financiamiento privado', en: 'Private financing', descriptionEs: 'Crédito empresarial con interés y riesgo de incumplimiento.', descriptionEn: 'Business lending with interest and default risk.', actionEs: 'Consultar simulador', actionEn: 'Open simulator' },
  { icon: Beer, href: '/inversion', es: 'Lotes productivos', en: 'Production batches', descriptionEs: 'Consulta el modelo de producción y liquidación. Financiación según disponibilidad.', descriptionEn: 'Explore the production and settlement model. Funding subject to availability.', actionEs: 'Conocer los lotes', actionEn: 'Explore batches' },
] as const;

export function ShareOfferingsSection() {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const steps = es ? ['Explora el negocio', 'Consulta términos y riesgos', 'Verifica tu identidad', 'Solicita participación'] : ['Explore the business', 'Review terms and risks', 'Verify your identity', 'Request participation'];

  return (
    <section id="oportunidades-societarias" aria-labelledby="share-opportunities-title"
      className={`scroll-mt-32 ${styles.offerSection} py-14 text-white sm:py-20`}>
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-12">
        <FadeInSection>
          <div className="max-w-3xl">
            <h2 id="share-opportunities-title" className="font-outfit text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
              {es ? 'Participa en las utilidades de nuestros negocios' : 'Share in the profits of our businesses'}
            </h2>
            <p className="mt-3 max-w-2xl text-base leading-7 text-slate-300">
              {es ? 'Explora los negocios y sus condiciones de participación económica. No te hace socio ni accionista. La consulta es informativa.'
                : 'Explore the businesses and their economic participation terms. It does not make you a partner or shareholder. This is for information only.'}
            </p>
          </div>
        </FadeInSection>
        <div className="mt-8 grid auto-rows-fr gap-4 sm:grid-cols-2 lg:grid-cols-3"
          role="region" aria-label={es ? 'Negocios disponibles para consulta' : 'Businesses to explore'}>
          {shareOfferings.map((offer, index) => {
            const photo = offeringGalleries[offer.id]?.[0];
            const summary = summaries[offer.id];
            return (
              <FadeInSection key={offer.id} delay={Math.min(index % 3 * .075, .15)} className="h-full">
                <article className={styles.offerCard}>
                  <div className={styles.offerMedia}>
                    {photo && <PublicSharePreview id={offer.id} alt={photo.caption} />}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <p className="mb-2 text-xs font-semibold text-slate-300">{summary[es ? 0 : 1]}</p>
                    <h3 className="break-words font-outfit text-2xl font-semibold leading-snug">{offer.name}</h3>
                    <p className="mt-1 text-sm text-slate-300">{offer.location}</p>
                    <p className="mb-4 mt-3 text-sm leading-6 text-slate-300">{summary[es ? 2 : 3]}</p>
                    <div className="mt-auto">
                      <a href={`/socios/${offer.id}`} className={styles.offerAction}
                        aria-label={es ? `Consultar condiciones de ${offer.name} · ${offer.location} (requiere cuenta)` : `Review terms for ${offer.name} · ${offer.location} (account required)`}>
                        {es ? 'Consultar condiciones' : 'Review terms'} <ArrowUpRight size={17} aria-hidden="true" />
                      </a>
                      <p className="text-xs leading-5 text-slate-400">{es ? 'Importes y documentos con tu cuenta' : 'Amounts and documents with your account'}</p>
                    </div>
                  </div>
                </article>
              </FadeInSection>
            );
          })}
        </div>
        <p className="mt-5 flex items-start gap-2 text-sm leading-6 text-slate-300">
          <ShieldCheck size={18} className="mt-1 shrink-0 text-slate-400" aria-hidden="true" />
          {es ? 'La participación está sujeta a disponibilidad, documentación y condiciones de cada negocio. Invertir implica riesgos; el rendimiento no está garantizado.'
            : 'Participation is subject to availability, documentation and each business’s terms. Investing involves risk; returns are not guaranteed.'}
        </p>
        <div className="mt-10 border-t border-white/10 pt-8">
          <h3 className="font-outfit text-2xl font-semibold sm:text-3xl">{es ? 'Modalidades de participación' : 'Participation options'}</h3>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {paths.map(({ icon: Icon, href, es: nameEs, en: nameEn, descriptionEs, descriptionEn, actionEs, actionEn }) => (
              <article key={href} className={styles.pathCard}>
                <span className={styles.pathIcon}><Icon size={20} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h4 className="font-semibold">{es ? nameEs : nameEn}</h4>
                  <p className="mt-1 text-sm leading-6 text-slate-300">{es ? descriptionEs : descriptionEn}</p>
                  <a href={href} className={styles.pathLink}>{es ? actionEs : actionEn}<ArrowUpRight size={14} aria-hidden="true" /></a>
                </div>
              </article>
            ))}
          </div>
          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[.025] p-5">
            <h3 className="flex items-center gap-2 font-semibold"><FileText size={18} aria-hidden="true" />{es ? 'Antes de participar' : 'Before participating'}</h3>
            <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step, i) => <li key={step} className="flex items-center gap-3 text-sm text-slate-200"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/15 text-slate-300 tabular-nums">{i + 1}</span>{step}</li>)}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

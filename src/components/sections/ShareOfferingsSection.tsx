'use client';

import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import { shareOfferings } from '@/lib/investment/share-offerings';
import { offeringGalleries } from '@/lib/investment/offering-galleries';
import previewSources from '@/lib/investment/public-share-previews.json';
import { useLanguage } from '@/contexts/LanguageContext';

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
        sizes="(max-width: 639px) 86vw, (max-width: 1023px) 46vw, (max-width: 1279px) 32vw, 24vw"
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

export function ShareOfferingsSection() {
  const track = useRef<HTMLDivElement>(null);
  const { locale } = useLanguage();
  const es = locale === 'es';

  function move(direction: number) {
    const element = track.current;
    if (!element) return;
    const card = element.firstElementChild as HTMLElement | null;
    const distance = card ? card.getBoundingClientRect().width + 16 : element.clientWidth;
    element.scrollBy({
      left: direction * distance,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  return (
    <section id="oportunidades-societarias" aria-labelledby="share-opportunities-title"
      className="overflow-hidden border-b border-white/10 bg-[#0b1015] py-14 text-white sm:py-20">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-12">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#e3b653]">
              {es ? 'Participación empresarial' : 'Business participation'}
            </p>
            <h2 id="share-opportunities-title" className="font-outfit text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
              {es ? 'Hazte socio de nuestros negocios' : 'Explore business ownership'}
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/70 sm:text-base">
              {es ? 'Explora las oportunidades de participación y consulta las condiciones de cada negocio.'
                : 'Explore participation opportunities and review the terms for each business.'}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => move(-1)} aria-label={es ? 'Negocio anterior' : 'Previous business'}
              className="grid h-11 w-11 place-items-center rounded-full border border-white/20 hover:border-[#e3b653] focus-visible:outline-2 focus-visible:outline-[#e3b653]">
              <ArrowLeft size={19} />
            </button>
            <button type="button" onClick={() => move(1)} aria-label={es ? 'Siguiente negocio' : 'Next business'}
              className="grid h-11 w-11 place-items-center rounded-full border border-white/20 hover:border-[#e3b653] focus-visible:outline-2 focus-visible:outline-[#e3b653]">
              <ArrowRight size={19} />
            </button>
          </div>
        </div>
        <div ref={track} className="mt-7 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4"
          role="region" aria-label={es ? 'Negocios disponibles para consulta' : 'Businesses to explore'} tabIndex={0}>
          {shareOfferings.map(offer => {
            const photo = offeringGalleries[offer.id]?.[0];
            return (
              <article key={offer.id} className="flex min-w-0 shrink-0 basis-[86%] snap-start flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141a20] sm:basis-[46%] lg:basis-[31.5%] xl:basis-[24%]">
                <div className="relative aspect-[16/10] overflow-hidden bg-[#1b232b]">
                  {photo && <PublicSharePreview id={offer.id} alt={photo.caption} />}
                </div>
                <div className="flex flex-1 flex-col p-4 sm:p-5">
                  <h3 className="break-words font-outfit text-xl font-semibold leading-snug">{offer.name}</h3>
                  <p className="mt-1 text-sm leading-6 text-white/65">{offer.location}</p>
                  <a href={`/socios/${offer.id}`}
                    className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#e3b653] px-4 text-sm font-semibold text-[#171207] hover:bg-[#f1c75b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3b653]"
                    aria-label={es ? `Más información sobre ${offer.name} · ${offer.location}` : `More information about ${offer.name} · ${offer.location}`}>
                    {es ? 'Más información' : 'More information'} <ArrowUpRight size={16} aria-hidden="true" />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
        <p className="mt-2 text-xs leading-5 text-white/55">
          {es ? 'La participación está sujeta a disponibilidad, documentación y condiciones de cada negocio. Invertir implica riesgos.'
            : 'Participation is subject to availability, documentation and each business’s terms. Investing involves risk.'}
        </p>
      </div>
    </section>
  );
}

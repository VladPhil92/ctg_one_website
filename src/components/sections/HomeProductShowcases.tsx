'use client';

import React from 'react';
import Image from 'next/image';
import { m, useReducedMotion } from 'framer-motion';
import { LazyMotionProvider } from '@/components/ui/LazyMotionProvider';
import { ArrowUpRight, Beer, PawPrint, TrendingUp } from 'lucide-react';

import { Container } from '@/components/ui';
import { useLanguage } from '@/contexts/LanguageContext';
import nvetHomeBannerSrc from '@/data/nvet-home-banner';
import { getCapabilityProof, getPublicProofStatus, type PublicProofStatus } from '@/data/technology-proof';

const LinkButton = ({
  href,
  children,
  accent = 'gold',
  external = false,
}: {
  href: string;
  children: React.ReactNode;
  accent?: 'gold' | 'green' | 'outline';
  external?: boolean;
}) => {
  const classes = accent === 'green'
    ? 'bg-[#54c895] text-[#06251a] hover:bg-[#73d8ab]'
    : accent === 'outline'
      ? 'border border-white/[0.14] bg-white/[0.03] text-white hover:border-[#d6ae56]/40 hover:bg-white/[0.06]'
      : 'bg-[#d6ae56] text-black hover:bg-[#f1c75b]';

  return (
    <a
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-xs font-semibold uppercase tracking-[0.1em] transition-all hover:-translate-y-0.5 ${classes}`}
    >
      {children}
      <ArrowUpRight size={14} aria-hidden="true" />
    </a>
  );
};

const PUBLIC_STATUS_LABELS: Record<PublicProofStatus, { es: string; en: string }> = {
  LIVE: { es: 'Activo', en: 'Live' },
  BETA: { es: 'Beta', en: 'Beta' },
  PARTIAL: { es: 'Parcial', en: 'Partial' },
  'IN DEVELOPMENT': { es: 'En desarrollo', en: 'In development' },
  ROADMAP: { es: 'Hoja de ruta', en: 'Roadmap' },
};

type ShowcaseMode = 'all' | 'technology' | 'business';

export const HomeProductShowcases: React.FC<{ mode?: ShowcaseMode }> = ({ mode = 'all' }) => {
  const technology = mode === 'technology';
  const business = mode === 'business';
  const Wrapper = technology ? 'div' : 'section';
  const { locale } = useLanguage();
  const es = locale === 'es';
  const nvetStatusLabel = es ? 'New Vets Care App · En desarrollo' : 'New Vets Care App · In development';
  const ctgoProof = getCapabilityProof('web3');
  const ctgoStatus = getPublicProofStatus(ctgoProof);
  const ctgoStatusLabel = PUBLIC_STATUS_LABELS[ctgoStatus][es ? 'es' : 'en'];
  const reduceMotion = useReducedMotion();
  const reveal = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 34 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.16 },
        transition: { duration: 0.62, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <LazyMotionProvider>
    <Wrapper className={technology ? "relative overflow-hidden bg-[#05080d] pb-16 sm:pb-20" : "relative overflow-hidden bg-[#030507] py-16 sm:py-20"} aria-labelledby={technology ? undefined : "featured-products-title"}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_14%_12%,rgba(214,174,86,.09),transparent_28%),radial-gradient(circle_at_88%_64%,rgba(74,144,226,.08),transparent_30%)]" aria-hidden="true" />
      <Container size="large" className="relative z-10">
        {!technology && <m.div {...reveal} className="mb-10 flex flex-col gap-4 sm:mb-12 md:flex-row md:items-end md:justify-between">
          <div className="max-w-3xl">
            <h2 id="featured-products-title" className="font-outfit text-3xl font-semibold leading-[1.02] tracking-[-0.04em] text-white sm:text-4xl md:text-5xl">
              {business ? (es ? 'Productos y servicios' : 'Products and services') : (es ? 'Una cuenta que conecta experiencias distintas.' : 'One account connecting different experiences.')}
            </h2>
          </div>
          {!business && <p className="max-w-lg text-sm leading-6 text-white/52 sm:text-base">
            {es
              ? 'Productos reales. Experiencias distintas: cerveza artesanal, tecnología cívica y salud veterinaria conectadas por un mismo ecosistema digital.'
              : 'Real products. Distinct experiences: craft beer, civic technology and veterinary care connected by one digital ecosystem.'}
          </p>}
        </m.div>}

        <div className="grid gap-5 lg:grid-cols-12">
          {!business && <m.article
            {...reveal}
            whileHover={reduceMotion ? undefined : { y: -5 }}
            data-technology-project="vertice"
            className="group relative overflow-hidden rounded-[30px] border border-[#8eb8e1]/20 bg-[#0c1826] text-white lg:col-span-12"
          >
            <div className="grid lg:min-h-[560px] lg:grid-cols-[0.88fr_1.12fr]">
              <div className="relative z-10 flex flex-col justify-center bg-gradient-to-br from-[#132337] to-[#0c1826] p-7 sm:p-10 md:p-12 lg:p-14">
                <div className="mb-7 w-fit max-w-full rounded-lg bg-[#c6d2df] px-4 py-3">
                <Image
                  src="/images/vertice/vertice-wordmark.webp"
                  alt="VÉRTICE"
                  width={1066}
                  height={238}
                  unoptimized
                  className="h-auto w-[180px] max-w-full sm:w-[205px]"
                />
                </div>
                <h3 className="max-w-xl font-outfit text-4xl font-semibold leading-[1.01] tracking-[-0.045em] text-[#e7eff9] sm:text-5xl">
                  {es ? 'La ciudad también puede tener un sistema operativo.' : 'A city can have an operating system too.'}
                </h3>
                <p className="mt-5 max-w-xl text-sm leading-7 text-[#b2c4d8] sm:text-base">
                  {es
                    ? 'VÉRTICE convierte reportes, propuestas, deliberación y seguimiento ciudadano en evidencia pública y trazable.'
                    : 'VÉRTICE turns reports, proposals, deliberation and civic follow-up into public, traceable evidence.'}
                </p>
                <div className="mt-8">
                  <a
                    href="https://vertice.ctgone.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#a9c8e8] px-5 text-xs font-semibold uppercase tracking-[0.1em] text-[#0c1826] transition-colors hover:bg-[#c5dcf3] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#a9c8e8]"
                  >
                    {es ? 'Explorar VÉRTICE' : 'Explore VÉRTICE'}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                </div>
              </div>

              <div className="relative aspect-[8/5] overflow-hidden bg-[#101e2e] lg:aspect-auto lg:min-h-full">
                <m.div
                  className="absolute inset-0"
                  whileHover={reduceMotion ? undefined : { scale: 1.025 }}
                  transition={{ duration: 0.55, ease: 'easeOut' }}
                >
                  <Image
                    src="/images/vertice/cartagena-civic-panorama-dark.svg"
                    alt={es ? 'Ilustración de VÉRTICE sobre participación ciudadana en Cartagena' : 'VÉRTICE civic participation illustration for Cartagena'}
                    fill
                    unoptimized
                    sizes="(min-width: 1024px) 56vw, 100vw"
                    className="object-contain object-center"
                  />
                </m.div>
              </div>
            </div>
          </m.article>}

          {!technology && <m.article
            {...reveal}
            whileHover={reduceMotion ? undefined : { y: -5 }}
            className={`group overflow-hidden rounded-[30px] border border-[#d6ae56]/18 bg-[#090805] ${business ? "lg:col-span-12 lg:grid lg:grid-cols-2 lg:items-center" : "lg:col-span-6"}`}
          >
            <div className="relative aspect-[16/10] overflow-hidden border-b border-white/[0.06] bg-[#050403]">
              <m.div
                className="absolute inset-0 grid grid-cols-2 gap-3 p-5 sm:p-7"
                whileHover={reduceMotion ? undefined : { scale: 1.02 }}
                transition={{ duration: 0.55, ease: 'easeOut' }}
              >
                <div className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-black/20">
                  <Image src="/images/inversion/ctg-craft-beer-irish-red-ale.webp" alt="CTG Craft Beer Irish Red Ale" fill unoptimized sizes="(min-width: 1024px) 25vw, 45vw" className="object-contain p-3" />
                </div>
                <div className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-black/20">
                  <Image src="/images/inversion/ctg-craft-beer-porter.webp" alt="CTG Craft Beer Porter" fill unoptimized sizes="(min-width: 1024px) 25vw, 45vw" className="object-contain p-3" />
                </div>
              </m.div>
            </div>
            <div className="p-7 sm:p-9">
              <div className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#f1c75b]">
                <Beer size={14} aria-hidden="true" /> CTG Craft Beer
              </div>
              <h3 className="mt-4 font-outfit text-3xl font-semibold tracking-[-0.035em] text-white sm:text-4xl">
                {es ? 'Cerveza artesanal. Producción real.' : 'Craft beer. Real production.'}
              </h3>
              <p className="mt-4 text-sm leading-6 text-white/52">
                {es ? 'Portafolio artesanal nacido en Cartagena y conectado a la infraestructura digital de CTG One.' : 'A Cartagena-born craft portfolio connected to CTG One’s digital infrastructure.'}
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <LinkButton href="/craft-beer" accent="outline">{es ? 'Explorar Craft Beer' : 'Explore Craft Beer'}</LinkButton>
                <LinkButton href="/inversion" accent="outline"><TrendingUp size={14} aria-hidden="true" />{es ? 'Ver inversión' : 'View investment'}</LinkButton>
              </div>
            </div>
          </m.article>}

          {!business && <m.article
            {...reveal}
            whileHover={reduceMotion ? undefined : { y: -5 }}
            data-technology-project="nvet"
            className={`group overflow-hidden rounded-[30px] border border-[#54c895]/20 bg-[#091c1c] text-[#e8f5f0] ${technology ? "lg:col-span-12 lg:grid lg:grid-cols-[1.05fr_.95fr] lg:items-stretch" : "lg:col-span-6"}`}
          >
            <div className={`relative aspect-[16/10] overflow-hidden bg-[#061524] ${technology ? "lg:aspect-auto lg:min-h-[420px]" : ""}`}>
              <m.div
                className="absolute inset-0"
                whileHover={reduceMotion ? undefined : { scale: 1.025 }}
                transition={{ duration: 0.55, ease: 'easeOut' }}
              >
                <Image
                  src={nvetHomeBannerSrc}
                  alt={es ? 'Visual oficial de New Vets Care App' : 'Official New Vets Care App visual'}
                  fill
                  unoptimized
                  sizes="(min-width: 1024px) 50vw, 100vw"
                  className="object-contain object-center p-3 sm:p-5"
                />
              </m.div>
            </div>
            <div className={`flex flex-col justify-center bg-gradient-to-br from-[#102b29] to-[#091c1c] p-7 sm:p-9 ${technology ? "lg:p-14" : ""}`}>
              <div aria-label={nvetStatusLabel} className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#83d8b0]">
                <PawPrint size={14} aria-hidden="true" />
                <span>New Vets Care App</span>
                <span aria-hidden="true">·</span>
                <span>{es ? 'En desarrollo' : 'In development'}</span>
              </div>
              <h3 className="mt-4 font-outfit text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">New Vets Care App</h3>
              <p className="mt-4 text-sm leading-6 text-[#b6cec6]">
                {es ? 'Cuidado veterinario, más cerca. Mascotas, citas, seguimiento y atención dentro de una sola experiencia digital.' : 'Veterinary care, closer. Pets, appointments, follow-up and care in one digital experience.'}
              </p>
              <div className="mt-7">
                <LinkButton href="/nvetcareapp" accent="green">{es ? 'Explorar New Vets Care App' : 'Explore New Vets Care App'}</LinkButton>
              </div>
            </div>
          </m.article>}
        </div>

        {!business && <m.aside
          {...reveal}
          data-technology-project="ctgo"
          className="mt-5 overflow-hidden rounded-[26px] border border-white/10 bg-[#111820] p-5 sm:p-6 lg:grid lg:grid-cols-[auto_1fr] lg:gap-7"
          aria-label={es ? 'Estado público de CTGO' : 'CTGO public status'}
        >
          <div className="mx-auto mb-4 h-16 w-16 shrink-0 sm:h-20 sm:w-20 lg:mb-0">
            <Image
              src="/images/logo/ctg-one-coin-icon.png"
              alt={es ? 'Moneda dorada de CTG One con la mariamulata' : 'CTG One gold coin with the mariamulata bird'}
              width={112}
              height={112}
              className="h-full w-full object-contain drop-shadow-[0_8px_24px_rgba(214,174,86,.35)]"
            />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-300">CTGO · {ctgoStatusLabel}</p>
            <h3 className="mt-2 text-xl font-semibold text-white sm:text-2xl">
              {es ? 'CTGO, la moneda de uso del ecosistema CTG One' : 'CTGO, the everyday-use coin of the CTG One ecosystem'}
            </h3>
            <p className="mt-3 text-sm leading-6 text-slate-300">{es ? 'Activo digital diseñado para el ecosistema. Sin venta pública ni mercado abierto actualmente; sus funciones se habilitan por fases.' : 'A digital asset designed for the ecosystem. No public sale or open market today; functions roll out in phases.'}</p>
            <details className="mt-4 border-t border-white/10 pt-2">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-slate-300">{es ? 'Consultar utilidad y detalles técnicos' : 'Review utility and technical details'}</summary>
            <div className="mt-2 grid gap-4 text-sm leading-6 text-slate-300 md:grid-cols-3">
              <div>
                <p className="font-semibold text-white/85">{es ? '¿Qué es?' : 'What is it?'}</p>
                <p className="mt-1">
                  {es
                    ? 'Es una moneda digital creada para usarse dentro de ctgone.com: una llave de acceso a los servicios del ecosistema, no un producto para especular.'
                    : 'A digital coin created to be used inside ctgone.com: a key to the ecosystem’s services, not a product for speculation.'}
                </p>
              </div>
              <div>
                <p className="font-semibold text-white/85">{es ? '¿Cómo conseguirlo?' : 'How to get it?'}</p>
                <p className="mt-1">
                  {es
                    ? 'Hoy todavía no hay venta pública ni mercado abierto. La adquisición estará disponible próximamente, por fases, y la anunciaremos aquí.'
                    : 'There is no public sale or open market yet. Acquisition will be available soon, in phases, and we will announce it here.'}
                </p>
              </div>
              <div>
                <p className="font-semibold text-white/85">{es ? '¿Para qué sirve?' : 'What is it for?'}</p>
                <p className="mt-1">
                  {es
                    ? 'Está pensado para pagos, CTG Rewards, trazabilidad y reservas y experiencias dentro de CTG One. Estos usos se activan por fases y no todos están disponibles hoy.'
                    : 'It is designed for payments, CTG Rewards, traceability, and bookings and experiences within CTG One. These uses roll out in phases and not all are available today.'}
                </p>
              </div>
            </div>
            <p className="mt-4 break-all text-xs leading-5 text-slate-300">
              {es
                ? 'Su valor depende de la oferta y la demanda y no se garantiza un precio fiat fijo. CTGO ya está desplegado y verificado en Polygon PoS. Contrato: 0xe4200d6beD0DB8E720Cbb840c572182676515132. Liquidez, gobierno e indexación de precio continúan en consolidación.'
                : 'Its value depends on supply and demand, and no fixed fiat price is guaranteed. CTGO is deployed and verified on Polygon PoS. Contract: 0xe4200d6beD0DB8E720Cbb840c572182676515132. Liquidity, governance, and price indexing remain under consolidation.'}
            </p>
            </details>
            <div className="mt-4">
              <LinkButton href="/ctgotoken" accent="outline">{es ? 'Ver CTGO' : 'View CTGO'}</LinkButton>
            </div>
          </div>
        </m.aside>}
      </Container>
    </Wrapper>
    </LazyMotionProvider>
  );
};

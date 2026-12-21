'use client';

import React from 'react';
import Image from 'next/image';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Beer, Coins, PawPrint, TrendingUp } from 'lucide-react';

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
    <Wrapper className={technology ? "relative overflow-hidden bg-[#05080d] pb-16 sm:pb-20" : "relative overflow-hidden bg-[#030507] py-16 sm:py-20"} aria-labelledby={technology ? undefined : "featured-products-title"}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_14%_12%,rgba(214,174,86,.09),transparent_28%),radial-gradient(circle_at_88%_64%,rgba(74,144,226,.08),transparent_30%)]" aria-hidden="true" />
      <Container size="large" className="relative z-10">
        {!technology && <motion.div {...reveal} className="mb-10 flex flex-col gap-4 sm:mb-12 md:flex-row md:items-end md:justify-between">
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
        </motion.div>}

        <div className="grid gap-5 lg:grid-cols-12">
          {!business && <motion.article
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
                <motion.div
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
                </motion.div>
              </div>
            </div>
          </motion.article>}

          {!technology && <motion.article
            {...reveal}
            whileHover={reduceMotion ? undefined : { y: -5 }}
            className={`group overflow-hidden rounded-[30px] border border-[#d6ae56]/18 bg-[#090805] ${business ? "lg:col-span-12 lg:grid lg:grid-cols-2 lg:items-center" : "lg:col-span-6"}`}
          >
            <div className="relative aspect-[16/10] overflow-hidden border-b border-white/[0.06] bg-[#050403]">
              <motion.div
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
              </motion.div>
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
          </motion.article>}

          {!business && <motion.article
            {...reveal}
            whileHover={reduceMotion ? undefined : { y: -5 }}
            data-technology-project="nvet"
            className={`group overflow-hidden rounded-[30px] border border-[#54c895]/20 bg-[#091c1c] text-[#e8f5f0] ${technology ? "lg:col-span-12 lg:grid lg:grid-cols-[1.05fr_.95fr] lg:items-stretch" : "lg:col-span-6"}`}
          >
            <div className={`relative aspect-[16/10] overflow-hidden bg-[#061524] ${technology ? "lg:aspect-auto lg:min-h-[420px]" : ""}`}>
              <motion.div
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
              </motion.div>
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
          </motion.article>}
        </div>

        {!technology && <motion.aside
          {...reveal}
          className="mt-5 flex flex-col gap-5 rounded-[22px] border border-white/[0.07] bg-white/[0.025] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
          aria-label={es ? 'Estado público de CTGO' : 'CTGO public status'}
        >
          <div className="flex max-w-4xl items-start gap-4">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d6ae56]/20 bg-[#d6ae56]/[0.06] text-[#f1c75b]">
              <Coins size={17} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#f1c75b]">CTGO · {ctgoStatusLabel}</p>
              <p className="mt-2 text-sm leading-6 text-white/50">
                {es
                  ? 'CTGO ya está desplegado y verificado en Polygon PoS. El contrato canónico es 0xe4200d6beD0DB8E720Cbb840c572182676515132; liquidez, gobierno e indexación de precio continúan en consolidación y no se garantiza un precio fiat fijo.'
                  : 'CTGO is deployed and verified on Polygon PoS. The canonical contract is 0xe4200d6beD0DB8E720Cbb840c572182676515132; liquidity, governance, and price indexing remain under consolidation and no fixed fiat price is guaranteed.'}
              </p>
            </div>
          </div>
          <div className="shrink-0">
            <LinkButton href="/ctgotoken" accent="outline">{es ? 'Ver CTGO' : 'View CTGO'}</LinkButton>
          </div>
        </motion.aside>}
      </Container>
    </Wrapper>
  );
};

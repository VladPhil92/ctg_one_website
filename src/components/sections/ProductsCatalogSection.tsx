'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Building2 } from 'lucide-react';

import { Container } from '@/components/ui';
import { FadeInSection } from '@/components/ui/FadeInSection';
import type { DashboardServiceStatus } from '@/config/dashboard-services';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  PRODUCT_CATALOG,
  type CatalogBrand,
  type CatalogOffering,
} from '@/data/products-catalog';

const STATUS_LABELS: Record<DashboardServiceStatus, { es: string; en: string }> = {
  LIVE: { es: 'Disponible', en: 'Available' },
  ACCOUNT: { es: 'Disponible con cuenta', en: 'Available with account' },
  BETA: { es: 'Beta pública', en: 'Public beta' },
  PARTIAL: { es: 'Implementación parcial', en: 'Partial implementation' },
  'IN DEVELOPMENT': { es: 'En desarrollo', en: 'In development' },
  DEVELOPMENT: { es: 'En desarrollo', en: 'In development' },
  PILOT: { es: 'Piloto', en: 'Pilot' },
  CONSOLIDATION: { es: 'En consolidación', en: 'Under consolidation' },
  ROADMAP: { es: 'Próximamente', en: 'Coming soon' },
};

const AVAILABLE: ReadonlySet<DashboardServiceStatus> = new Set(['LIVE', 'ACCOUNT', 'BETA', 'PILOT']);

const isExternal = (href: string) => href.startsWith('http://') || href.startsWith('https://');

const OfferingCard: React.FC<{ offering: CatalogOffering; es: boolean }> = ({ offering, es }) => {
  const status = STATUS_LABELS[offering.status][es ? 'es' : 'en'];
  const available = AVAILABLE.has(offering.status);
  const name = es ? offering.nameEs : offering.nameEn;
  const cta = es ? offering.ctaEs : offering.ctaEn;
  const external = offering.href ? isExternal(offering.href) : false;

  return (
    <article
      data-catalog-offering={offering.id}
      className="flex h-full flex-col rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 transition-colors hover:border-[#d6ae56]/30 sm:p-6"
    >
      <span
        className={`mb-4 inline-flex w-fit items-center rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.13em] ${
          available ? 'border-[#54c895]/30 bg-[#54c895]/[0.07] text-[#83d8b0]' : 'border-white/[0.1] bg-white/[0.03] text-white/55'
        }`}
      >
        {status}
      </span>
      <h4 className="font-outfit text-xl font-semibold tracking-[-0.025em] text-white">{name}</h4>
      <p className="mt-2 flex-1 text-sm leading-6 text-white/55">{es ? offering.descriptionEs : offering.descriptionEn}</p>
      {offering.href && cta && (
        <a
          href={offering.href}
          target={external ? '_blank' : undefined}
          rel={external ? 'noopener noreferrer' : undefined}
          aria-label={`${cta}: ${name}`}
          className="mt-5 inline-flex min-h-11 w-fit items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#f1c75b] transition-colors hover:text-white"
        >
          {cta}
          <ArrowUpRight size={13} aria-hidden="true" />
        </a>
      )}
    </article>
  );
};

const BrandBlock: React.FC<{ brand: CatalogBrand; es: boolean }> = ({ brand, es }) => (
  <div data-catalog-brand={brand.id} className="mt-8 first:mt-0">
    <div className="mb-4 flex items-center gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#d6ae56]/20 bg-[#d6ae56]/[0.05] text-[#f1c75b]">
        {brand.icon ? (
          <Image src={brand.icon} alt="" width={32} height={32} className="h-8 w-8 object-contain" />
        ) : (
          <Building2 size={20} aria-hidden="true" />
        )}
      </span>
      <div>
        <h3 className="font-outfit text-lg font-semibold tracking-[-0.02em] text-white">{brand.name}</h3>
        {brand.lineEs && (
          <p className="text-xs uppercase tracking-[0.1em] text-white/45">{es ? brand.lineEs : brand.lineEn}</p>
        )}
      </div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {brand.offerings.map((offering) => (
        <OfferingCard key={offering.id} offering={offering} es={es} />
      ))}
    </div>
  </div>
);

export const ProductsCatalogSection: React.FC = () => {
  const { locale } = useLanguage();
  const es = locale === 'es';

  return (
    <section className="relative overflow-hidden bg-[#030507] pb-16 pt-6 sm:pb-24" aria-labelledby="products-catalog-title">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_14%_8%,rgba(214,174,86,.09),transparent_28%),radial-gradient(circle_at_88%_40%,rgba(74,144,226,.07),transparent_30%)]" aria-hidden="true" />
      <Container size="large" className="relative z-10">
        <FadeInSection>
          <header className="max-w-3xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f1c75b]">{es ? 'Productos y servicios' : 'Products and services'}</p>
            <h1 id="products-catalog-title" className="mt-4 font-outfit text-4xl font-semibold leading-[1.02] tracking-[-0.045em] text-white sm:text-5xl md:text-6xl">
              {es ? 'Todo lo que construye y opera CTG One, por sector y por marca.' : 'Everything CTG One builds and operates, by sector and by brand.'}
            </h1>
            <p className="mt-5 text-sm leading-7 text-white/55 sm:text-base">
              {es
                ? 'Cada sector del ecosistema reúne las empresas y marcas que lo desarrollan y lo que ofrecen hoy. Lo que aún no está disponible se marca como en desarrollo o próximamente.'
                : 'Each ecosystem sector gathers the companies and brands behind it and what they offer today. Anything not yet available is marked as in development or coming soon.'}
            </p>
          </header>

          <nav aria-label={es ? 'Sectores' : 'Sectors'} className="mt-8 flex flex-wrap gap-2">
            {PRODUCT_CATALOG.map((sector) => (
              <a
                key={sector.id}
                href={`#${sector.id}`}
                className="inline-flex min-h-11 items-center rounded-full border border-white/[0.12] bg-white/[0.03] px-4 text-xs font-semibold uppercase tracking-[0.1em] text-white/75 transition-colors hover:border-[#d6ae56]/40 hover:text-white"
              >
                {es ? sector.labelEs : sector.labelEn}
              </a>
            ))}
          </nav>
        </FadeInSection>

        <div className="mt-12 space-y-14 sm:space-y-16">
          {PRODUCT_CATALOG.map((sector) => (
            <FadeInSection key={sector.id}>
              <section id={sector.id} data-catalog-sector={sector.id} aria-labelledby={`sector-${sector.id}`} className="scroll-mt-32 border-t border-white/[0.08] pt-8">
                <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div className="max-w-3xl">
                    <h2 id={`sector-${sector.id}`} className="font-outfit text-2xl font-semibold tracking-[-0.03em] text-white sm:text-3xl">
                      {es ? sector.labelEs : sector.labelEn}
                    </h2>
                    {sector.titleEs && (
                      <p className="mt-2 text-sm leading-6 text-white/50">{es ? sector.titleEs : sector.titleEn}</p>
                    )}
                  </div>
                  {sector.processHref && (
                    <Link href={sector.processHref} className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-white/60 transition-colors hover:text-white">
                      {es ? 'Ver mapa de proceso' : 'View process map'}
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </Link>
                  )}
                </div>
                {sector.brands.map((brand) => (
                  <BrandBlock key={`${sector.id}-${brand.id}`} brand={brand} es={es} />
                ))}
              </section>
            </FadeInSection>
          ))}
        </div>
      </Container>
    </section>
  );
};

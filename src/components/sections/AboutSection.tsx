'use client';

import React from 'react';
import Image from 'next/image';
import { Container } from '@/components/ui';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { Badge } from '@/components/ui/Badge';
import { useLanguage } from '@/contexts/LanguageContext';
import config from '@/config/config.json';
import {
  DEVELOPMENT_PRODUCTS,
  HOLDING_COMPANIES,
  HOLDING_COMPANY_COUNT,
  HOLDING_SECTORS,
  HOLDING_TIMELINE,
} from '@/data/about-holding';
import {
  BedDouble,
  Beer,
  BrainCircuit,
  ConciergeBell,
  Cpu,
  Gamepad2,
  Gem,
  GraduationCap,
  Globe,
  Coins,
  HardHat,
  Hexagon,
  Hotel,
  Landmark,
  MapPin,
  PawPrint,
  Sandwich,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  HeartPulse,
  TrendingUp,
  UtensilsCrossed,
  Users,
  Wine,
  type LucideIcon,
} from 'lucide-react';
import { OfficesLink } from '@/components/illustrations/AboutIllustrations';

const offices = config.contact.offices;
const HQ = offices.find((office) => office.administrative) ?? offices[0];

const companyIcons: Record<string, LucideIcon> = {
  gastrobar: UtensilsCrossed,
  beer: Beer,
  security: ShieldCheck,
  suites: Hotel,
  burger: Sandwich,
  dental: Stethoscope,
};

const sectorIcons: Record<string, LucideIcon> = {
  food: UtensilsCrossed,
  drinks: Wine,
  hospitality: BedDouble,
  experiences: Sparkles,
  health: HeartPulse,
  safety: HardHat,
  hr: Users,
  tech: Cpu,
};

const productIcons: Record<string, LucideIcon> = {
  token: Coins,
  vertice: Hexagon,
  nvets: PawPrint,
  trade: TrendingUp,
  obelisco: Landmark,
  learning: GraduationCap,
  concierge: ConciergeBell,
  ai: BrainCircuit,
  game: Gamepad2,
  world: Globe,
};

const headingClass = 'font-outfit font-semibold text-3xl sm:text-4xl md:text-5xl tracking-[-0.035em] leading-[1.05]';

export const AboutSection: React.FC = () => {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const lang = es ? 'es' : 'en';

  const copy = es
    ? {
        badge: 'Nosotros · CTG One',
        title: 'El holding tecnológico detrás del',
        titleHighlight: 'ecosistema empresarial CTG.',
        intro: 'Desarrollamos empresas, marcas y tecnología.',
        stats: [
          [String(HOLDING_COMPANY_COUNT), 'Empresas y marcas'],
          [String(HOLDING_SECTORS.length), 'Sectores'],
          [String(DEVELOPMENT_PRODUCTS.length), 'Productos en desarrollo'],
        ],
        holdingBadge: 'Estructura',
        holdingTitle: 'Un holding,',
        holdingHighlight: 'varias empresas y marcas.',
        holdingAria: 'Diagrama del holding: CTG One y sus empresas y marcas',
        holdingCore: 'Holding tecnológico',
        legalNit: 'NIT',
        sectorsBadge: 'Sectores',
        sectorsTitle: 'Dónde',
        sectorsHighlight: 'desarrollamos negocios.',
        timelineBadge: 'Trayectoria',
        timelineTitle: 'De los negocios tradicionales a',
        timelineHighlight: 'un ecosistema virtual.',
        productsBadge: 'Tecnología',
        productsTitle: 'Productos en',
        productsHighlight: 'desarrollo.',
        productsStatus: 'En desarrollo para lanzamiento comercial',
        productsNote: 'Ninguno de estos productos se presenta como lanzado.',
        officesBadge: 'Sedes',
        officesMapLabel: 'Mapa de Colombia con las sedes',
        officesTitle: 'Presencia en',
        officesHighlight: 'tres ciudades de Colombia.',
        officesText: 'Sede administrativa en Cartagena y sedes en Sincelejo, Sucre, y Floridablanca, Santander.',
        hqLabel: 'Sede administrativa',
        officeLabel: 'Sede',
      }
    : {
        badge: 'About · CTG One',
        title: 'The technology holding behind the',
        titleHighlight: 'CTG business ecosystem.',
        intro: 'We develop companies, brands and technology.',
        stats: [
          [String(HOLDING_COMPANY_COUNT), 'Companies & brands'],
          [String(HOLDING_SECTORS.length), 'Sectors'],
          [String(DEVELOPMENT_PRODUCTS.length), 'Products in development'],
        ],
        holdingBadge: 'Structure',
        holdingTitle: 'One holding,',
        holdingHighlight: 'many companies and brands.',
        holdingAria: 'Holding diagram: CTG One and its companies and brands',
        holdingCore: 'Technology holding',
        legalNit: 'NIT',
        sectorsBadge: 'Sectors',
        sectorsTitle: 'Where we',
        sectorsHighlight: 'build businesses.',
        timelineBadge: 'Journey',
        timelineTitle: 'From traditional businesses to',
        timelineHighlight: 'a virtual ecosystem.',
        productsBadge: 'Technology',
        productsTitle: 'Products in',
        productsHighlight: 'development.',
        productsStatus: 'In development for commercial launch',
        productsNote: 'None of these products is presented as launched.',
        officesBadge: 'Offices',
        officesMapLabel: 'Map of Colombia showing the offices',
        officesTitle: 'Presence in',
        officesHighlight: 'three Colombian cities.',
        officesText: 'Administrative headquarters in Cartagena and offices in Sincelejo, Sucre, and Floridablanca, Santander.',
        hqLabel: 'Administrative headquarters',
        officeLabel: 'Office',
      };

  return (
    <section id="about" className="relative overflow-hidden bg-bg-primary">
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute -top-24 right-[-12%] w-[760px] h-[760px] rounded-full" style={{ background: 'radial-gradient(circle, rgba(212,162,89,0.075) 0%, rgba(212,162,89,0.02) 36%, transparent 68%)' }} />
        <div className="absolute left-[8%] top-[12%] h-[78%] w-px bg-gradient-to-b from-transparent via-white/[0.035] to-transparent" />
        <div className="absolute right-[8%] top-[5%] h-[88%] w-px bg-gradient-to-b from-transparent via-accent/[0.055] to-transparent" />
      </div>

      {/* Hero */}
      <div className="relative pt-10 sm:pt-16 md:pt-20 pb-16 sm:pb-24">
        <Container>
          <FadeInSection>
            <Badge variant="accent" className="mb-7">{copy.badge}</Badge>
            <h1 className="font-outfit font-semibold text-4xl sm:text-5xl md:text-6xl xl:text-[4.2rem] leading-[1.03] tracking-[-0.04em] max-w-4xl mb-6">
              <span className="text-white">{copy.title}</span>{' '}
              <span className="text-accent">{copy.titleHighlight}</span>
            </h1>
            <p className="text-base sm:text-lg text-text-secondary max-w-2xl">{copy.intro}</p>
          </FadeInSection>

          <FadeInSection delay={0.15}>
            <div className="grid grid-cols-3 border-y border-white/[0.055] mt-12">
              {copy.stats.map(([value, label], index) => (
                <div key={label} className={`py-6 sm:py-9 px-3 sm:px-7 ${index > 0 ? 'border-l border-white/[0.045]' : ''}`}>
                  <div className="text-3xl sm:text-4xl font-outfit font-medium text-accent tracking-tight mb-1.5">{value}</div>
                  <div className="text-[10px] sm:text-xs uppercase tracking-[0.12em] text-text-dim">{label}</div>
                </div>
              ))}
            </div>
          </FadeInSection>
        </Container>
      </div>

      {/* Holding diagram */}
      <div className="relative py-20 sm:py-28 bg-bg-secondary border-y border-white/[0.035]">
        <Container>
          <FadeInSection>
            <Badge variant="accent" className="mb-6">{copy.holdingBadge}</Badge>
            <h2 className={`${headingClass} mb-12 sm:mb-16`}>
              <span className="text-white">{copy.holdingTitle}</span>{' '}
              <span className="text-accent">{copy.holdingHighlight}</span>
            </h2>
          </FadeInSection>

          <div role="group" aria-label={copy.holdingAria} className="holding-org">
            <FadeInSection>
              <div className="relative mx-auto flex w-56 flex-col items-center text-center">
                <span className="holding-core-glow" aria-hidden="true" />
                <span className="relative flex h-40 w-40 items-center justify-center rounded-full border border-accent/45 bg-gradient-to-b from-[#1c1710] to-black shadow-[0_0_80px_rgba(212,162,89,0.22),inset_0_0_30px_rgba(212,162,89,0.08)]">
                  <span className="absolute inset-[-14px] rounded-full border border-dashed border-accent/30 about-spin-slow" aria-hidden="true" />
                  <span className="absolute inset-[-28px] rounded-full border border-accent/10 holding-ring-reverse" aria-hidden="true" />
                  <Image
                    src="/images/logo/ctg-one-coin-icon.png"
                    alt=""
                    width={176}
                    height={176}
                    sizes="112px"
                    priority
                    className="about-float relative h-28 w-28 object-contain drop-shadow-[0_6px_18px_rgba(212,162,89,0.45)]"
                  />
                </span>
                <span className="mt-5 font-outfit text-2xl tracking-tight text-white">CTG <span className="text-accent">One</span></span>
                <span className="mt-1 text-[10px] uppercase tracking-[0.18em] text-text-dim">{copy.holdingCore}</span>
              </div>
            </FadeInSection>

            <div className="holding-trunk mx-auto xl:h-14" aria-hidden="true"><span className="holding-pulse holding-pulse-v" /></div>

            <ul className="holding-grid relative grid gap-6 mx-auto sm:max-w-2xl md:max-w-3xl xl:max-w-none xl:grid-cols-6 xl:gap-4 xl:pt-7">
              <span className="holding-spine xl:hidden" aria-hidden="true" />
              <span className="hidden xl:block holding-bus" aria-hidden="true"><span className="holding-pulse holding-pulse-h" /></span>
              {HOLDING_COMPANIES.map((company, index) => {
                const Icon = companyIcons[company.icon];
                return (
                  <li key={company.id} className="relative">
                    <span className="holding-branch" aria-hidden="true" />
                    <FadeInSection delay={0.05 + index * 0.07} className="h-full">
                      <div className="holding-card group relative h-full overflow-hidden p-5">
                        <span className="absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-accent/70 to-transparent" aria-hidden="true" />
                        <span className="absolute -right-10 -top-10 h-28 w-28 rounded-full bg-accent/10 blur-2xl transition-opacity duration-500 group-hover:opacity-100 opacity-50" aria-hidden="true" />
                        <span className="relative mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-accent/35 bg-gradient-to-br from-accent/[0.2] to-accent/[0.03] text-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                          <Icon size={22} strokeWidth={1.4} aria-hidden="true" />
                        </span>
                        <h3 className="relative font-outfit text-lg leading-snug text-white">{company.name}</h3>
                        <p className="relative mt-1.5 text-[11px] uppercase leading-relaxed tracking-[0.1em] text-accent/85">{company.kind[lang]}</p>
                        {(company.legalName || company.website) && (
                          <div className="relative mt-4 border-t border-white/[0.06] pt-3 text-[11px] leading-relaxed text-text-dim">
                            {company.legalName && <div>{company.legalName}</div>}
                            {company.nit && <div>{copy.legalNit} {company.nit}</div>}
                            {company.website && <div className="text-text-muted">{company.website}</div>}
                          </div>
                        )}
                      </div>
                    </FadeInSection>
                  </li>
                );
              })}
            </ul>
          </div>
        </Container>
      </div>

      {/* Sectors */}
      <div className="relative py-20 sm:py-28">
        <Container>
          <FadeInSection>
            <Badge variant="accent" className="mb-6">{copy.sectorsBadge}</Badge>
            <h2 className={`${headingClass} mb-10`}>
              <span className="text-white">{copy.sectorsTitle}</span>{' '}
              <span className="text-accent">{copy.sectorsHighlight}</span>
            </h2>
          </FadeInSection>
          <ul className="flex flex-wrap gap-3">
            {HOLDING_SECTORS.map((sector, index) => {
              const Icon = sectorIcons[sector.icon];
              return (
                <li key={sector.id}>
                  <FadeInSection delay={0.03 + index * 0.04}>
                    <span className="inline-flex items-center gap-2.5 rounded-full border border-accent/25 bg-accent/[0.04] px-4 py-2.5 text-sm text-white">
                      <Icon size={16} strokeWidth={1.5} className="text-accent" aria-hidden="true" />
                      {sector.label[lang]}
                    </span>
                  </FadeInSection>
                </li>
              );
            })}
          </ul>
        </Container>
      </div>

      {/* Timeline */}
      <div className="relative py-20 sm:py-28 bg-bg-secondary border-y border-white/[0.035]">
        <Container>
          <FadeInSection>
            <Badge variant="accent" className="mb-6">{copy.timelineBadge}</Badge>
            <h2 className={`${headingClass} mb-12 sm:mb-16`}>
              <span className="text-white">{copy.timelineTitle}</span>{' '}
              <span className="text-accent">{copy.timelineHighlight}</span>
            </h2>
          </FadeInSection>
          <ol className="relative grid gap-10 md:grid-cols-3 md:gap-6">
            <span className="hidden md:block absolute top-[11px] left-0 right-0 h-px bg-gradient-to-r from-accent/60 via-accent/30 to-accent/5" aria-hidden="true" />
            <span className="md:hidden absolute top-2 bottom-2 left-[11px] w-px bg-gradient-to-b from-accent/60 to-accent/5" aria-hidden="true" />
            {HOLDING_TIMELINE.map((step, index) => (
              <li key={step.id} className="relative pl-10 md:pl-0 md:pt-10">
                <FadeInSection delay={0.06 + index * 0.1}>
                  <span className="absolute left-0 top-0 h-6 w-6 rounded-full border border-accent bg-bg-primary flex items-center justify-center" aria-hidden="true">
                    <span className={`h-2 w-2 rounded-full bg-accent ${index === HOLDING_TIMELINE.length - 1 ? 'about-pulse' : ''}`} />
                  </span>
                  <span className="text-[10px] tracking-[0.2em] text-accent/70">0{index + 1}</span>
                  <h3 className="mt-1 font-outfit text-xl text-white tracking-tight">{step.title[lang]}</h3>
                  <p className="mt-2 text-sm text-text-muted leading-relaxed max-w-sm">{step.detail[lang]}</p>
                </FadeInSection>
              </li>
            ))}
          </ol>
        </Container>
      </div>

      {/* Products in development */}
      <div className="relative py-20 sm:py-28">
        <Container>
          <FadeInSection>
            <Badge variant="accent" className="mb-6">{copy.productsBadge}</Badge>
            <h2 className={`${headingClass} mb-4`}>
              <span className="text-white">{copy.productsTitle}</span>{' '}
              <span className="text-accent">{copy.productsHighlight}</span>
            </h2>
            <p className="text-sm text-text-muted mb-10">{copy.productsStatus}. {copy.productsNote}</p>
          </FadeInSection>
          <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
            {DEVELOPMENT_PRODUCTS.map((product, index) => {
              const Icon = productIcons[product.icon] ?? Gem;
              return (
                <li key={product.id}>
                  <FadeInSection delay={0.03 + index * 0.04} className="h-full">
                    <div className="group relative h-full min-h-[150px] rounded-2xl border border-white/[0.06] bg-white/[0.012] p-4 sm:p-5 overflow-hidden hover:border-accent/30 transition-colors duration-500">
                      <span className="absolute -right-8 -top-8 w-24 h-24 rounded-full bg-accent/10 blur-2xl opacity-40 group-hover:opacity-80 transition-opacity" aria-hidden="true" />
                      <span className="relative w-11 h-11 mb-4 rounded-xl border border-accent/25 bg-accent/[0.06] flex items-center justify-center text-accent">
                        <Icon size={20} strokeWidth={1.4} aria-hidden="true" />
                      </span>
                      <h3 className="relative font-outfit text-base text-white leading-snug">{product.name}</h3>
                      {product.note && <p className="relative mt-1 text-[11px] uppercase tracking-[0.1em] text-text-dim">{product.note[lang]}</p>}
                      <p className="relative mt-3 text-[10px] uppercase tracking-[0.1em] text-accent/70">{copy.productsStatus}</p>
                    </div>
                  </FadeInSection>
                </li>
              );
            })}
          </ul>
        </Container>
      </div>

      {/* Offices */}
      <div className="relative py-20 sm:py-28 bg-bg-secondary border-t border-white/[0.035]">
        <Container>
          <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-12 lg:gap-16 items-center">
            <FadeInSection direction="left">
              <div>
                <Badge variant="accent" className="mb-6">{copy.officesBadge}</Badge>
                <h2 className={`${headingClass} mb-6`}>
                  <span className="text-white">{copy.officesTitle}</span>{' '}
                  <span className="text-accent">{copy.officesHighlight}</span>
                </h2>
                <p className="text-sm sm:text-base text-text-muted leading-relaxed mb-8">{copy.officesText}</p>
                <div className="grid sm:grid-cols-2 gap-4">
                  {offices.map((office) => (
                    <div key={office.city} className="rounded-2xl border border-white/[0.06] bg-black/20 p-5">
                      <div className="flex items-center gap-2 mb-3 text-accent">
                        <MapPin size={16} strokeWidth={1.5} aria-hidden="true" />
                        <span className="text-[11px] uppercase tracking-[0.14em]">{office === HQ ? copy.hqLabel : copy.officeLabel}</span>
                      </div>
                      <div className="font-outfit text-xl text-white">{office.city}</div>
                      <div className="text-xs text-text-dim mt-1">{office.department}</div>
                      <div className="text-xs text-text-muted mt-3 leading-relaxed">{office.address}</div>
                    </div>
                  ))}
                </div>
              </div>
            </FadeInSection>
            <FadeInSection direction="right" delay={0.12}>
              <OfficesLink count={offices.length} cities={[offices[0].city, offices[1].city, offices[2].city]} ariaLabel={`${copy.officesMapLabel}: ${offices.map((o) => `${o.city}, ${o.department}`).join('; ')}`} className="w-full max-h-[640px] rounded-3xl border border-white/[0.05] bg-gradient-to-br from-accent/[0.05] to-transparent" />
            </FadeInSection>
          </div>
        </Container>
      </div>
    </section>
  );
};

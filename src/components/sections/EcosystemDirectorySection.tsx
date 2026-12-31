'use client';

import React from 'react';
import Image from 'next/image';
import {
  ArrowUpRight,
  Beer,
  BookOpen,
  BrainCircuit,
  Coins,
  Gamepad2,
  Landmark,
  PawPrint,
  School,
  UtensilsCrossed,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';

import { Container } from '@/components/ui';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { PUBLIC_ECOSYSTEM_SERVICES, type DashboardService, type DashboardServiceStatus } from '@/config/dashboard-services';
import { useLanguage } from '@/contexts/LanguageContext';
import Link from 'next/link';
import { ServiceIllustration } from './ServiceIllustration';
import styles from './EcosystemDirectorySection.module.css';

const SERVICE_ART_IDS = new Set(['investment', 'craft-beer', 'pisao', 'knowledge', 'education-jp', 'learning-center', 'wallet', 'token', 'learning-center-marketplace', 'rewards', 'nvet', 'world-makers']);

/* Visual progress track (decorative): step reached per public status, out of 4. Not a measured percentage. */
const PROGRESS_STEPS: Partial<Record<DashboardServiceStatus, number>> = {
  ROADMAP: 1,
  DEVELOPMENT: 2,
  'IN DEVELOPMENT': 2,
  CONSOLIDATION: 3,
  PARTIAL: 3,
};

const SERVICE_ICONS: Record<string, LucideIcon> = {
  'world-makers': Gamepad2,
  wallet: WalletCards,
  investment: Beer,
  'craft-beer': Beer,
  pisao: UtensilsCrossed,
  nvet: PawPrint,
  vertice: Landmark,
  token: Coins,
  knowledge: BrainCircuit,
  'education-jp': BookOpen,
  'learning-center': School,
};

const HOME_FEATURED_SERVICE_IDS = new Set(['world-makers', 'craft-beer', 'nvet', 'vertice']);

const STATUS_LABELS_ES: Record<DashboardServiceStatus, string> = {
  LIVE: 'Disponible',
  ACCOUNT: 'Disponible con cuenta',
  BETA: 'En prueba',
  PARTIAL: 'Implementación parcial',
  'IN DEVELOPMENT': 'En desarrollo',
  PILOT: 'Piloto',
  DEVELOPMENT: 'En desarrollo',
  CONSOLIDATION: 'En consolidación',
  ROADMAP: 'Hoja de ruta',
};

const STATUS_LABELS_EN: Record<DashboardServiceStatus, string> = {
  LIVE: 'Available',
  ACCOUNT: 'Available with account',
  BETA: 'In testing',
  PARTIAL: 'Partial implementation',
  'IN DEVELOPMENT': 'In development',
  PILOT: 'Pilot',
  DEVELOPMENT: 'In development',
  CONSOLIDATION: 'Under consolidation',
  ROADMAP: 'Roadmap',
};

const AVAILABLE_STATUSES = new Set<DashboardServiceStatus>(['LIVE', 'ACCOUNT']);

type EcosystemDirectoryMode = 'home' | 'full';

const ServiceCard = ({ service, label, es, evolving = false, compact = false }: { service: DashboardService; label: string; es: boolean; evolving?: boolean; compact?: boolean }) => {
  const step = PROGRESS_STEPS[service.status] ?? 1;
  const Icon = SERVICE_ICONS[service.id] ?? BrainCircuit;
  const href = service.publicHref ?? service.href;
  const description = !es && service.descriptionEn ? service.descriptionEn : service.description;
  const cta = !es && service.publicCtaEn ? service.publicCtaEn : (service.publicCta ?? service.cta);
  const isExternal = href.startsWith('http://') || href.startsWith('https://');
  const isVertice = service.id === 'vertice';

  const available = AVAILABLE_STATUSES.has(service.status);
  // Public discovery of the investment program is available; new contributions
  // are still controlled. Match the legal and risk disclosures.
  const displayLabel = service.id === 'investment' && service.status === 'BETA'
    ? (es ? 'Beta cerrada' : 'Closed beta')
    : label;
  if (compact) return (
    <article className="group flex h-full flex-col rounded-2xl border border-white/10 bg-[#101820] p-5 transition-colors hover:border-white/25">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[.06] text-slate-300"><Icon size={19} aria-hidden="true" /></span>
        <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${available ? 'border-emerald-400/25 text-emerald-200' : 'border-white/15 text-slate-300'}`}>{displayLabel}</span>
      </div>
      <h3 className="font-outfit text-lg font-semibold text-white">{service.title}</h3>
      <p className="mt-2 flex-1 text-sm leading-6 text-slate-300">{description}</p>
      <a href={href} data-service-key={service.serviceKey} target={isExternal ? '_blank' : undefined} rel={isExternal ? 'noopener noreferrer' : undefined}
        className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-200 hover:text-[#f1d59a]">
        {cta}<ArrowUpRight size={15} aria-hidden="true" />
      </a>
    </article>
  );
  const onMove = (event: React.PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };

  return (
    <article className={`group ${styles.card} ${evolving ? styles.cardEvolving : ''}`} onPointerMove={onMove}>
      <div className={`${styles.stage} ${evolving ? styles.stageTall : ''}`}>
        {isVertice ? (
          <span className="absolute inset-0 flex items-center justify-center" aria-hidden="false">
            <span className="flex h-12 min-w-[130px] items-center justify-center rounded-lg bg-[#F7F9FC] px-3">
              <Image src="/images/vertice/vertice-wordmark.webp" alt="VÉRTICE" width={1066} height={238} unoptimized className="h-auto w-[108px]" />
            </span>
          </span>
        ) : SERVICE_ART_IDS.has(service.id) ? (
          <ServiceIllustration serviceId={service.id} />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-[#f1c75b]">
            <Icon size={34} aria-hidden="true" />
          </span>
        )}
        {evolving && (
          <span className={styles.track} aria-hidden="true" data-step={step}>
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={`${styles.seg} ${n < step ? styles.segDone : ''} ${n === step ? styles.segNow : ''}`} />
            ))}
          </span>
        )}
      </div>
      <div className={styles.body}>
        {/* Badge lives beside the title in the DOM (stable a11y/test contract) but is positioned over the illustration. */}
        <span className={`${styles.badge} ${available ? '' : styles.badgeMuted}`}>{displayLabel}</span>
        <h3 className="font-outfit text-xl font-semibold tracking-[-0.025em] text-white">{service.title}</h3>
        <p className="mt-2 flex-1 text-sm leading-6 text-white/55">{description}</p>
        <a
          href={href}
          data-service-key={service.serviceKey}
          target={isExternal ? '_blank' : undefined}
          rel={isExternal ? 'noopener noreferrer' : undefined}
          className={styles.cta}
        >
          {cta}
          <ArrowUpRight size={13} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
        </a>
      </div>
    </article>
  );
};

export const EcosystemDirectorySection: React.FC<{ mode?: EcosystemDirectoryMode }> = ({ mode = 'home' }) => {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const labels = es ? STATUS_LABELS_ES : STATUS_LABELS_EN;
  const isFullDirectory = mode === 'full';
  const visibleServices = isFullDirectory
    ? PUBLIC_ECOSYSTEM_SERVICES
    : PUBLIC_ECOSYSTEM_SERVICES.filter(
        (service) => service.status !== 'ROADMAP' && !HOME_FEATURED_SERVICE_IDS.has(service.id),
      );
  const availableServices = visibleServices.filter((service) => AVAILABLE_STATUSES.has(service.status));
  const evolvingServices = visibleServices.filter((service) => !AVAILABLE_STATUSES.has(service.status));

  return (
    <section className={`relative overflow-hidden border-y border-white/[0.05] bg-[#050709] ${isFullDirectory ? "py-20 sm:py-24" : "py-14 sm:py-20"}`} aria-labelledby="ecosystem-directory-title">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_10%,rgba(214,174,86,.08),transparent_32%),radial-gradient(circle_at_85%_80%,rgba(36,140,255,.05),transparent_34%)]" aria-hidden="true" />
      <Container size="large" className="relative z-10">
        <FadeInSection>
          <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="max-w-3xl">
              <h2 id="ecosystem-directory-title" className="font-outfit text-3xl font-semibold tracking-[-0.04em] text-white sm:text-4xl md:text-5xl">
                {isFullDirectory
                  ? (es ? 'Todo el ecosistema, con su estado real.' : 'The full ecosystem, with its real status.')
                  : (es ? 'Servicios y disponibilidad' : 'Services and availability')}
              </h2>
              <p className="mt-5 max-w-2xl text-sm leading-7 text-text-muted sm:text-base">
                {isFullDirectory
                  ? (es
                      ? 'Este directorio reúne las experiencias públicas del ecosistema, incluidas las que están en desarrollo o en hoja de ruta, para que su nivel de madurez sea explícito.'
                      : 'This directory brings together the ecosystem’s public experiences, including those in development or on the roadmap, so their maturity is explicit.')
                  : (es
                      ? 'Wallet, inversión, gastronomía, conocimiento y educación: accesos directos al resto del ecosistema.'
                      : 'Wallet, investment, food, knowledge and education: direct access to the rest of the ecosystem.')}
              </p>

            </div>
            {!isFullDirectory && (
              <Link href="/ecosystem" className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#f1c75b] transition hover:text-white">
                {es ? 'Ver ecosistema completo' : 'View full ecosystem'} <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            )}
          </div>
        </FadeInSection>

        {availableServices.length > 0 && (
          <div className="mt-10">
            <div className="mb-5 flex items-center gap-3">
              <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
              <h3 className="font-outfit text-xl font-semibold text-white">{es ? 'Disponible ahora' : 'Available now'}</h3>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {availableServices.map((service, index) => (
                <FadeInSection key={service.id} delay={Math.min(index * 0.06, 0.24)} className="h-full">
                  <ServiceCard service={service} label={labels[service.status]} es={es} compact={!isFullDirectory} />
                </FadeInSection>
              ))}
            </div>
          </div>
        )}

        {evolvingServices.length > 0 && (
          <div className="mt-14 border-t border-white/[0.06] pt-10">
            <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="font-outfit text-xl font-semibold text-white">{es ? 'En evolución' : 'In evolution'}</h3>
                {isFullDirectory && (
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-text-muted">
                    {es
                      ? 'Estos productos son visibles, pero su estado indica que todavía no deben entenderse como una experiencia completamente disponible.'
                      : 'These products are visible, but their status indicates they should not yet be treated as fully available experiences.'}
                  </p>
                )}
              </div>
              <Link href="/technology/status" className="inline-flex min-h-11 items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/55 transition hover:text-[#f1c75b]">
                {es ? 'Consultar estado técnico' : 'View technical status'} <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            </div>
            <div className={isFullDirectory ? styles.evolveGrid : "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"}>
              {evolvingServices.map((service, index) => (
                <FadeInSection key={service.id} delay={Math.min(index * 0.06, 0.24)} className="h-full">
                  <ServiceCard service={service} label={labels[service.status]} es={es} evolving compact={!isFullDirectory} />
                </FadeInSection>
              ))}
            </div>
          </div>
        )}
      </Container>
    </section>
  );
};

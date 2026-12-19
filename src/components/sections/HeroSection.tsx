'use client';

import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Building2, CalendarDays, Compass, Layers3, MapPin } from 'lucide-react';
import { Container } from '@/components/ui';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { Button } from '@/components/ui/Button';
import { BlockchainNetwork } from '@/components/BlockchainNetwork';
import { trackFunnelEvent } from '@/lib/analytics/client';
import { HERO } from '@/data/content';
import { HERO_ECOSYSTEM_PREVIEWS } from '@/data/hero-ecosystem-previews';
import { getCapabilityProof, getPublicProofStatus } from '@/data/technology-proof';
import { useLanguage } from '@/contexts/LanguageContext';
import styles from '@/styles/CommandCenter.module.css';

const METRIC_ICONS = {
  building: Building2,
  layers: Layers3,
  calendar: CalendarDays,
  location: MapPin,
} as const;

export const HeroSection: React.FC = () => {
  const { locale, t } = useLanguage();
  const es = locale === 'es';
  const [previewId, setPreviewId] = useState<string | null>(null);
  const preview = HERO_ECOSYSTEM_PREVIEWS.find((unit) => unit.id === previewId);

  function previewNode(event: React.SyntheticEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const id = target.closest('[data-ecosystem-process-link]')?.getAttribute('data-ecosystem-process-link');
    if (id && HERO_ECOSYSTEM_PREVIEWS.some((unit) => unit.id === id)) setPreviewId(id);
  }

  useEffect(() => {
    void trackFunnelEvent('home_viewed', { sourcePath: '/' });
  }, []);

  // Canonical maturity remains attached to the Hero contract without forcing
  // technical status language into the first consumer-facing message.
  const identityStatus = getPublicProofStatus(getCapabilityProof('identity-auth'));
  const dataStatus = getPublicProofStatus(getCapabilityProof('data-security'));
  const aiStatus = getPublicProofStatus(getCapabilityProof('ai-layer'));

  const eyebrow = es ? 'Portal multiservicios · Una sola cuenta' : 'Multi-service portal · One account';
  const description = es
    ? 'Crea tu cuenta CTG One para conocer oportunidades de inversión y acceder a los productos y servicios de nuestras marcas.'
    : 'Create your CTG One account to explore investment opportunities and access products and services from our brands.';

  return (
    <section
      id="home"
      data-identity-status={identityStatus}
      data-data-status={dataStatus}
      data-ai-status={aiStatus}
      className={`${styles.theme} ${styles.heroShell} relative overflow-hidden pb-12 pt-[calc(5.75rem+env(safe-area-inset-top))] sm:pb-20 sm:pt-32 md:pt-36 lg:min-h-screen lg:pb-20 lg:pt-36 xl:pt-40`}
    >
      <div className={styles.heroSweep} aria-hidden="true" />
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute right-[4%] top-[18%] h-[520px] w-[520px] rounded-full bg-[#248cff]/[0.045] blur-3xl" />
        <div className="absolute left-[18%] top-[36%] h-[420px] w-[420px] rounded-full bg-[#d6ae56]/[0.04] blur-3xl" />
      </div>

      <Container size="large" className="relative z-10">
        <div className="grid grid-cols-1 items-center gap-7 sm:gap-10 lg:grid-cols-[1fr_1fr] lg:gap-8 xl:grid-cols-[1fr_1fr] xl:gap-12 2xl:gap-16">
          <div className="order-1 max-w-2xl">
            <FadeInSection delay={0.02}>
              <div className={`${styles.eyebrow} mb-4 max-w-full sm:mb-6`}>
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-[#ffd56a]/25" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#f1c75b] shadow-[0_0_9px_rgba(241,199,91,.6)]" />
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-[.15em] text-[#f1c75b] sm:text-xs">{eyebrow}</span>
              </div>
            </FadeInSection>

            <FadeInSection delay={0.08}>
              <h1 className="mb-4 max-w-[780px] text-balance font-outfit text-[clamp(2rem,9vw,2.75rem)] font-semibold leading-[1.02] sm:mb-7 sm:text-[clamp(3rem,4.8vw,5.3rem)] sm:leading-[.96] tracking-[-0.05em]">
                <span className="text-white">{es ? 'Una cuenta para' : 'One account to'}</span>{' '}
                <br />
                <span className="bg-gradient-to-r from-[#f1c75b] via-[#d6ae56] to-[#b88932] bg-clip-text text-transparent">
                  {es ? 'invertir y acceder a más.' : 'invest and discover more.'}
                </span>
              </h1>
            </FadeInSection>

            <FadeInSection delay={0.16}>
              <p className="mb-6 max-w-[640px] text-[15px] leading-relaxed text-text-muted sm:mb-9 sm:text-base sm:leading-[1.75]">{description}</p>
            </FadeInSection>

            <FadeInSection delay={0.2}>
              <div className="grid gap-2.5 sm:flex sm:flex-row sm:flex-wrap sm:gap-4">
                <Button
                  href="/registro"
                  onClick={() => { void trackFunnelEvent('create_account_clicked', { sourcePath: '/' }); }}
                  variant="primary"
                  size="md"
                  arrow
                  className="min-h-12 rounded-xl border border-[#ffd56a]/30 bg-[#d6ae56] px-6 shadow-[0_0_28px_rgba(214,174,86,.1)] hover:-translate-y-px hover:bg-[#f1c75b]"
                >
                  {es ? 'Crear mi cuenta' : 'Create my account'}
                </Button>
                <Button href="/inversion" variant="secondary" size="md" arrow className="min-h-12 rounded-xl border-[#248cff]/35 bg-[#07111d]/45 px-6 hover:-translate-y-px hover:border-[#248cff]/55 hover:bg-[#071a32]/45">
                  {es ? 'Ver oportunidades de inversión' : 'View investment opportunities'}
                </Button>
              </div>
            </FadeInSection>
          </div>

          <div className="order-2 flex min-w-0 justify-center lg:justify-end">
            <FadeInSection delay={0.1} direction="right" className="flex w-full justify-center lg:justify-end">
              <div data-ecosystem-stage className={styles.heroStage}>
                <div className={styles.heroStageHeader}>
                  <span className={styles.stageLabel}><Compass size={15} aria-hidden="true" />{es ? 'Arquitectura del ecosistema' : 'Ecosystem architecture'}</span>
                  <span className={styles.stageCore}>CTG ONE CORE</span>
                </div>
                <div className={`${styles.networkField} ${styles.stageNetwork}`} onMouseOver={previewNode} onFocus={previewNode}>
                  <BlockchainNetwork size="lg" interactive />
                </div>
                <div className={styles.stagePreview}>
                  <div className={styles.stagePreviewText} aria-live="polite" aria-atomic="true">
                    <span className={styles.stagePreviewTitle}>
                      {preview ? (es ? preview.es : preview.en) : (es ? 'Explora las categorías' : 'Explore the categories')}
                    </span>
                    <p>
                      {preview
                        ? (es ? preview.descriptionEs : preview.descriptionEn)
                        : (es ? 'Selecciona un nodo para abrir su proceso.' : 'Select a node to open its process.')}
                    </p>
                  </div>
                  <a className={styles.stageAction} href={preview?.href ?? '/ecosystem'}>
                    {preview ? (es ? 'Abrir proceso' : 'Open process') : (es ? 'Ver ecosistema' : 'View ecosystem')}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </a>
                </div>
                <details open className={styles.stageMobileNav}>
                  <summary>{es ? 'Ver categorías en lista' : 'View categories as a list'}</summary>
                  <nav aria-label={es ? 'Categorías del ecosistema' : 'Ecosystem categories'}>
                    {HERO_ECOSYSTEM_PREVIEWS.map((unit) => (
                      <a key={unit.id} href={unit.href}>
                        {es ? unit.es : unit.en}<ArrowUpRight size={14} aria-hidden="true" />
                      </a>
                    ))}
                  </nav>
                </details>
              </div>
            </FadeInSection>
          </div>
        </div>

        <FadeInSection delay={0.24}>
          <div className={`${styles.commandPanel} mt-10 lg:mt-6 xl:mt-8`}>
            <div className="grid grid-cols-2 lg:grid-cols-4">
              {HERO.metrics.map((metric, index) => {
                const Icon = METRIC_ICONS[metric.icon as keyof typeof METRIC_ICONS] ?? Layers3;
                return (
                  <div key={`${metric.label}-${metric.value}`} className={`flex min-h-[92px] min-w-0 items-center gap-2 sm:min-h-[112px] sm:gap-4 border-b border-r border-white/[.05] px-2.5 py-4 sm:px-6 sm:py-5 lg:min-h-[126px] lg:border-b-0 lg:px-7 ${index % 2 === 1 ? 'border-r-0 lg:border-r' : ''} ${index === HERO.metrics.length - 1 ? 'lg:border-r-0' : ''}`}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d6ae56]/20 bg-[#d6ae56]/[.025] text-[#f1c75b] sm:h-14 sm:w-14"><Icon className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={1.3} aria-hidden="true" /></span>
                    <div className="min-w-0">
                      <span className="mb-1 block break-words font-outfit text-xl font-semibold sm:text-2xl leading-none text-[#f1c75b] sm:text-3xl">{t(metric.value)}</span>
                      <span className="block text-[11px] font-semibold uppercase tracking-[.1em] text-text-muted sm:text-xs">{t(metric.label)}</span>
                      {'caption' in metric && <span className="mt-1 block whitespace-pre-line break-words text-[10px] leading-tight text-text-muted sm:text-xs">{metric.caption}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </FadeInSection>
      </Container>
    </section>
  );
};

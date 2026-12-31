'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, WalletCards, Building2 } from 'lucide-react';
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
import homeStyles from './HomeExperience.module.css';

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

  // Las animaciones aprobadas del hero se pausan mientras el hero está fuera de pantalla
  // (menos trabajo de estilo/composición al hacer scroll). No se quita ni cambia ninguna.
  // Se probó retenerlas hasta el primer pintado en móvil: empeoró el TBT en Lighthouse, así que no se hace.
  const shellRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    let visible = true;
    let started = false;
    const apply = () => { shell.dataset.motion = !started ? 'idle' : visible ? 'live' : 'paused'; };
    const start = () => { started = true; apply(); };
    const hasIdle = 'requestIdleCallback' in window;
    const idle = hasIdle ? window.requestIdleCallback(start, { timeout: 1500 }) : window.setTimeout(start, 600);
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting; if (started) apply();
    });
    observer?.observe(shell);
    return () => {
      observer?.disconnect();
      if (hasIdle) window.cancelIdleCallback(idle); else window.clearTimeout(idle);
    };
  }, []);

  // Canonical maturity remains attached to the Hero contract without forcing
  // technical status language into the first consumer-facing message.
  const identityStatus = getPublicProofStatus(getCapabilityProof('identity-auth'));
  const dataStatus = getPublicProofStatus(getCapabilityProof('data-security'));
  const aiStatus = getPublicProofStatus(getCapabilityProof('ai-layer'));

  const description = es
    ? 'Desarrollamos marcas y negocios en gastronomía, bebidas, hospitalidad y tecnología. Con una cuenta, explora las oportunidades de inversión y servicios como el crédito por libranza para pensionados y docentes del sector público.'
    : 'We develop brands and businesses in dining, beverages, hospitality and technology. With one account, explore investment opportunities and services such as payroll and pension loans for public school teachers and pensioners.';

  return (
    <section
      ref={shellRef}
      id="home"
      data-identity-status={identityStatus}
      data-data-status={dataStatus}
      data-ai-status={aiStatus}
      className={`${styles.theme} ${styles.heroShell} relative overflow-hidden`}
    >
      <div className={styles.heroSweep} aria-hidden="true" />

      <Container size="large" className="relative z-10">
        <div className="grid grid-cols-1 items-center gap-5 sm:gap-8 lg:grid-cols-[1.18fr_0.82fr] lg:gap-8 xl:gap-12">
          <div className="order-1 max-w-2xl">
            <FadeInSection delay={0.02} distance={20} duration={0.85}>
              <h1 className={styles.heroTitle}>
                <span className="text-white">{es ? 'Invierte en negocios' : 'Invest in businesses'}</span>{' '}
                <span className={styles.heroGold}>
                  {es ? 'de CTG One.' : 'from CTG One.'}
                </span>
              </h1>
            </FadeInSection>

            <FadeInSection delay={0.16}>
              <p className={styles.heroDescription}>{description}</p>
            </FadeInSection>

            <FadeInSection delay={0.2} className={styles.heroActionArea}>
              <div className={styles.heroActions}>
                <Button
                  href="#oportunidades-societarias"
                  variant="primary"
                  size="md"
                  arrow
                  className="min-h-12 rounded-full border border-[#ffd56a]/30 bg-[#d6ae56] px-6 shadow-[0_8px_28px_rgba(214,174,86,.12)] hover:bg-[#f1c75b]"
                >
                  {es ? 'Ver negocios para invertir' : 'Explore business investments'}
                </Button>
                <Button
                  href="/credito-vantage"
                  variant="outline"
                  size="md"
                  arrow
                  className="min-h-12 rounded-full border-accent/60 text-accent-light"
                >
                  {es ? 'Ver créditos' : 'View loans'}
                </Button>
                <Button
                  href="/registro"
                  onClick={() => { void trackFunnelEvent('create_account_clicked', { sourcePath: '/' }); }}
                  variant="secondary"
                  size="md"
                  arrow
                  className="min-h-12 rounded-full border-white/20 bg-transparent px-6 hover:border-[#d6ae56]/65 hover:bg-white/[0.04]"
                >
                  {es ? 'Crear mi cuenta' : 'Create my account'}
                </Button>
              </div>
            </FadeInSection>
            <nav className={homeStyles.heroShortcuts} aria-label={es ? 'Accesos directos' : 'Quick links'}>
              <a href="/wallet"><WalletCards size={18} aria-hidden="true" />{es ? 'Conocer CTG Wallet' : 'Discover CTG Wallet'}<ArrowUpRight size={14} aria-hidden="true" /></a>
              <a href="/ecosystem"><Building2 size={18} aria-hidden="true" />{es ? 'Conocer nuestras empresas' : 'Discover our businesses'}<ArrowUpRight size={14} aria-hidden="true" /></a>
            </nav>
          </div>

          <div className="order-2 flex min-w-0 justify-center lg:justify-end">
            <FadeInSection delay={0.1} direction="right" className="flex w-full justify-center lg:justify-end">
              <div data-ecosystem-stage className={styles.heroStage}>
                <div className={`${styles.networkField} ${styles.stageNetwork}`} onMouseOver={previewNode} onFocus={previewNode}>
                  <BlockchainNetwork size="lg" interactive />
                </div>
                <div className={styles.stagePreview} data-preview-active={Boolean(preview)}>
                  <div className={styles.stagePreviewText} aria-live="polite" aria-atomic="true">
                    {preview && <>
                      <span className={styles.stagePreviewTitle}>{es ? preview.es : preview.en}</span>
                      <p>{es ? preview.descriptionEs : preview.descriptionEn}</p>
                    </>}
                  </div>
                  <a className={styles.stageAction} href={preview?.href ?? '/ecosystem'}>
                    {preview ? (es ? 'Abrir proceso' : 'Open process') : (es ? 'Ver ecosistema' : 'View ecosystem')}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </a>
                </div>
                <details className={styles.stageMobileNav}>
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

        <FadeInSection delay={0.18}>
          <dl className={styles.heroFacts}>
            {HERO.metrics.map((metric) => (
              <div key={metric.label} className={styles.heroFact}>
                <dt>{t(metric.label)}</dt>
                <dd>{t(metric.value)}</dd>
                {'caption' in metric && <dd className={styles.heroFactCaption}>{metric.caption}</dd>}
              </div>
            ))}
          </dl>
        </FadeInSection>
      </Container>
    </section>
  );
};

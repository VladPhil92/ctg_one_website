'use client';

import React from 'react';
import { Container } from '@/components/ui';
import { Button } from '@/components/ui/Button';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import styles from './EcosystemEvolution.module.css';

type Variant = 'inline' | 'closing';

/* Single account invitation reused at three moments. Logged-in visitors get a link to their dashboard instead. */
export const EcosystemAccountButtons: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const { locale } = useLanguage();
  const es = locale === 'es';
  if (isLoading) return <div className={styles.slot} aria-hidden="true" />;
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      {isAuthenticated ? (
        <Button href="/dashboard" variant="primary" size="md" arrow className="rounded-[12px] bg-[#d6ae56] shadow-[0_0_28px_rgba(214,174,86,.18)]">
          {es ? 'Ir a mi cuenta' : 'Go to my account'}
        </Button>
      ) : (
        <>
          <Button href="/registro" variant="primary" size="md" arrow className="rounded-[12px] bg-[#d6ae56] shadow-[0_0_28px_rgba(214,174,86,.18)]">
            {es ? 'Crear mi cuenta' : 'Create my account'}
          </Button>
          <Button href="/iniciar-sesion" variant="secondary" size="md" className="rounded-[12px]">
            {es ? 'Iniciar sesión' : 'Sign in'}
          </Button>
        </>
      )}
    </div>
  );
};

export const EcosystemAccountCta: React.FC<{ variant: Variant }> = ({ variant }) => {
  const { isAuthenticated } = useAuth();
  const { locale } = useLanguage();
  const es = locale === 'es';

  if (variant === 'inline') {
    return (
      <Container>
        <div className={styles.ctaInline}>
          <p className="max-w-xl text-sm leading-relaxed text-text-muted">
            {isAuthenticated
              ? (es ? 'Tu cuenta CTG One conecta los accesos habilitados del ecosistema.' : 'Your CTG One account connects the enabled access across the ecosystem.')
              : (es ? 'Una cuenta CTG One te da un solo perfil para entrar a lo que está disponible en el ecosistema.' : 'One CTG One account gives you a single profile for what is available across the ecosystem.')}
          </p>
          <EcosystemAccountButtons />
        </div>
      </Container>
    );
  }

  return (
    <section className="relative overflow-hidden bg-[#030507] py-16 sm:py-24" aria-labelledby="ecosystem-account-title">
      <Container size="large">
        <FadeInSection>
          <div className={styles.cta}>
            <svg className={styles.ctaOrbit} viewBox="0 0 460 460" fill="none" aria-hidden="true" focusable="false">
              <g>
                <circle cx="230" cy="230" r="215" stroke="#d6ae56" strokeOpacity=".25" strokeDasharray="2 10" />
                <circle cx="445" cy="230" r="5" fill="#f1c75b" />
                <circle cx="230" cy="230" r="150" stroke="#d6ae56" strokeOpacity=".3" />
                <circle cx="230" cy="80" r="4" fill="#f1c75b" fillOpacity=".8" />
              </g>
            </svg>
            <div className="relative z-10 max-w-2xl">
              <h2 id="ecosystem-account-title" className="font-outfit text-3xl font-semibold tracking-[-0.04em] text-white sm:text-4xl">
                {isAuthenticated
                  ? (es ? 'Todo el ecosistema, desde tu cuenta.' : 'The whole ecosystem, from your account.')
                  : (es ? 'Una identidad. Un ecosistema.' : 'One identity. One ecosystem.')}
              </h2>
              <p className="mb-7 mt-4 text-sm leading-relaxed text-text-muted sm:text-base">
                {es
                  ? 'Crea tu cuenta para entrar a tu dashboard, gestionar identidad y Wallet, y conservar en un mismo perfil los accesos que tengas habilitados.'
                  : 'Create your account to enter your dashboard, manage identity and Wallet, and keep the access enabled for you under one profile.'}
              </p>
              <EcosystemAccountButtons />
            </div>
          </div>
        </FadeInSection>
      </Container>
    </section>
  );
};

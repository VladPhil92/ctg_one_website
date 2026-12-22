'use client';

import React from 'react';
import { Container } from '@/components/ui';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { BookOpenCheck, Fingerprint, WalletCards } from 'lucide-react';
import styles from '@/styles/CommandCenter.module.css';
import ctaStyles from './AccountCtaSection.module.css';

export const AccountCtaSection: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const { locale } = useLanguage();

  if (isLoading) return null;

  const copy = locale === 'es'
    ? {
        returningTitle: 'Todo lo que necesitas, en tu cuenta.',
        returningDescription: 'Consulta tu identidad, Wallet, actividad y accesos habilitados desde una sola interfaz conectada al ecosistema CTG One.',
        guestTitle: 'Una identidad. Un ecosistema.',
        guestDescription: 'Crea tu cuenta para entrar a tu dashboard, gestionar identidad y Wallet, y conservar en un mismo perfil tus accesos financieros y educativos habilitados.',
        accountButton: 'Ir a mi cuenta',
        createButton: 'Crear mi cuenta',
        signInButton: 'Iniciar sesión',
        identity: 'Identidad y verificación',
        wallet: 'Wallet y actividad',
        education: 'Accesos educativos',
      }
    : {
        returningTitle: 'Everything you need, in your account.',
        returningDescription: 'Review your identity, Wallet, activity, and enabled access from one interface connected to the CTG One ecosystem.',
        guestTitle: 'One identity. One ecosystem.',
        guestDescription: 'Create your account to enter your dashboard, manage identity and Wallet, and keep enabled financial and educational access under one profile.',
        accountButton: 'Go to my account',
        createButton: 'Create my account',
        signInButton: 'Sign in',
        identity: 'Identity and verification',
        wallet: 'Wallet and activity',
        education: 'Education access',
      };

  const signals = [
    { icon: Fingerprint, label: copy.identity },
    { icon: WalletCards, label: copy.wallet },
    { icon: BookOpenCheck, label: copy.education },
  ];

  return (
    <section className={`${styles.theme} relative overflow-hidden py-20 sm:py-24 md:py-28 lg:py-32`} style={{ backgroundColor: '#030507' }}>
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute left-1/2 top-1/2 h-[540px] w-[880px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: 'radial-gradient(ellipse, rgba(214,174,86,0.055) 0%, rgba(36,140,255,0.022) 42%, transparent 72%)' }} />
        <div className="absolute left-[6%] right-[6%] top-0 h-px bg-gradient-to-r from-transparent via-[#d6ae56]/30 to-transparent" />
        <svg className={ctaStyles.orbits} viewBox="0 0 640 640" fill="none" focusable="false">
          <g className={`${ctaStyles.ring} ${ctaStyles.ringA}`}>
            <circle cx="320" cy="320" r="300" stroke="#d6ae56" strokeOpacity=".22" strokeDasharray="2 10" />
            <circle cx="620" cy="320" r="5" fill="#f1c75b" />
          </g>
          <g className={`${ctaStyles.ring} ${ctaStyles.ringB}`}>
            <circle cx="320" cy="320" r="220" stroke="#d6ae56" strokeOpacity=".28" />
            <circle cx="320" cy="100" r="4" fill="#f1c75b" fillOpacity=".8" />
          </g>
          <circle cx="320" cy="320" r="140" stroke="#d6ae56" strokeOpacity=".14" />
        </svg>
      </div>

      <Container size="large" className="relative z-10">
        <FadeInSection>
          <div className="relative py-4 sm:py-8 lg:py-12">

            <div className="relative z-10 grid items-center gap-10 lg:grid-cols-[1fr_0.72fr] lg:gap-16">
              <div>

                <h2 className="mb-5 max-w-2xl text-3xl sm:text-4xl md:text-5xl font-outfit font-semibold tracking-[-0.04em] leading-[1.02] text-white">
                  {isAuthenticated ? copy.returningTitle : copy.guestTitle}
                </h2>
                <p className="mb-8 max-w-xl text-sm sm:text-base text-text-muted leading-relaxed">
                  {isAuthenticated ? copy.returningDescription : copy.guestDescription}
                </p>

                <div className="flex flex-col gap-3 sm:flex-row">
                  {isAuthenticated ? (
                    <Button href="/dashboard" variant="primary" size="md" arrow className="rounded-xl border border-[#ffd56a]/25 bg-[#d6ae56] hover:-translate-y-px">
                      {copy.accountButton}
                    </Button>
                  ) : (
                    <>
                      <Button href="/registro" variant="primary" size="md" arrow className="rounded-xl border border-[#ffd56a]/25 bg-[#d6ae56] hover:-translate-y-px">
                        {copy.createButton}
                      </Button>
                      <Button href="/iniciar-sesion" variant="secondary" size="md" className="rounded-xl border-[#248cff]/30 bg-[#071a32]/20 hover:border-[#248cff]/55 hover:bg-[#071a32]/35">
                        {copy.signInButton}
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <div className={ctaStyles.rail}>
                  {signals.map(({ icon: Icon, label }) => (
                    <div key={label} className={ctaStyles.signal}>
                      <span className={ctaStyles.iconWrap}>
                        <Icon className="h-[18px] w-[18px] shrink-0 text-[#f1c75b]" strokeWidth={1.4} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 text-sm text-white/80">{label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </FadeInSection>
      </Container>
    </section>
  );
};

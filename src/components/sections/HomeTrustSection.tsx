'use client';

import { ArrowUpRight, Building2, FileCheck2, MessageCircle, ShieldCheck } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { FadeInSection } from '@/components/ui/FadeInSection';
import styles from './HomeExperience.module.css';

export function HomeTrustSection() {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const links = [
    { icon: Building2, href: '/about', label: es ? 'Conocer la empresa' : 'About the company' },
    { icon: FileCheck2, href: '/technology/status', label: es ? 'Estado de los servicios' : 'Service status' },
    { icon: ShieldCheck, href: '/privacy', label: es ? 'Política de privacidad' : 'Privacy policy' },
    { icon: MessageCircle, href: '/pqr', label: es ? 'Peticiones, quejas y reclamos' : 'Requests and complaints' },
  ];
  return (
    <section id="confianza" aria-labelledby="home-trust-title" className={`scroll-mt-28 border-y border-white/10 py-14 text-white sm:py-20 ${styles.trust}`}>
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-12">
        <FadeInSection>
          <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
            <div className="max-w-xl">
              <h2 id="home-trust-title" className="font-outfit text-3xl font-semibold tracking-tight sm:text-5xl">{es ? 'Información para decidir' : 'Information to help you decide'}</h2>
              <p className="mt-4 text-base leading-7 text-slate-300">{es ? 'Conoce quiénes somos, consulta las capacidades disponibles y encuentra los canales oficiales de atención. Revisa las condiciones y los riesgos de cada servicio antes de contratar.' : 'Learn who we are, review available capabilities and find official support channels. Review each service’s terms and risks before proceeding.'}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {links.map(({ icon: Icon, href, label }) => <a key={href} href={href} className={styles.trustLink}><span className="flex items-center gap-3 font-semibold text-sm"><Icon size={19} className="shrink-0 text-slate-300" aria-hidden="true" />{label}</span><ArrowUpRight size={16} className="shrink-0 text-slate-300" aria-hidden="true" /></a>)}
            </div>
          </div>
        </FadeInSection>
      </div>
    </section>
  );
}

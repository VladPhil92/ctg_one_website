'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Building2, Cpu, Home, Network, Palette, Scale, ShieldCheck, Wallet } from 'lucide-react';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { useLanguage } from '@/contexts/LanguageContext';
import { ECOSYSTEM_TECHNOLOGY_UNITS, type EcosystemTechnologyUnit, type TechnologyStatus } from '@/data/ecosystem-technology';
import { ECOSYSTEM_PROCESSES } from '@/data/ecosystem-processes';
import { EcosystemUnitArt } from './EcosystemUnitArt';
import { PisaoPhotoCover } from '@/components/pisao/PisaoPhotos';
import styles from './EcosystemEvolution.module.css';

const LOGOS: Record<string, { src: string; w: number; h: number }> = {
  valderrama: { src: '/images/logo/valderrama-icon.png', w: 31, h: 36 },
  bechara: { src: '/images/logo/bechara-icon.png', w: 26, h: 36 },
  ctgone: { src: '/images/logo/ctg-one-coin-icon-192.webp', w: 32, h: 32 },
  nvetcare: { src: '/images/logo/nvet-care-icon.png', w: 40, h: 31 },
  pisao: { src: '/images/logo/pisao-gastrobar-icon.png', w: 40, h: 31 },
  craftbeer: { src: '/images/logo/ctg-craft-beer-icon.png', w: 32, h: 34 },
  guestlogistics: { src: '/images/logo/guest-logistics-icon.png', w: 34, h: 35 },
  oralgreen: { src: '/images/logo/oralgreen-icon.png', w: 44, h: 27 },
};
const FALLBACK_ICONS: Record<string, React.ReactNode> = {
  hotel: <Building2 size={22} strokeWidth={1.5} aria-hidden="true" />,
  building: <Home size={22} strokeWidth={1.5} aria-hidden="true" />,
  cpu: <Cpu size={22} strokeWidth={1.5} aria-hidden="true" />,
  scale: <Scale size={22} strokeWidth={1.5} aria-hidden="true" />,
  palette: <Palette size={22} strokeWidth={1.5} aria-hidden="true" />,
  wallet: <Wallet size={22} strokeWidth={1.5} aria-hidden="true" />,
};

/* Only destinations that already exist in the repo or in the public service registry. */
type UnitLink = { href: string; es: string; en: string; external?: boolean };
const PRODUCT_LINKS: Record<string, UnitLink[]> = {
  tech: [{ href: '/services', es: 'Explorar CTG One OS', en: 'Explore CTG One OS' }],
  veterinary: [{ href: '/nvetcareapp', es: 'Abrir New Vets Care App', en: 'Open New Vets Care App' }],
  craftbeer: [
    { href: '/inversion', es: 'Conocer inversión', en: 'Explore investment' },
    { href: '/craft-beer', es: 'Ver Craft Beer', en: 'View Craft Beer' },
  ],
  gastrobar: [{ href: 'https://pisaogastrobar.com', es: 'Visitar PISÁO', en: 'Visit PISÁO', external: true }],
};

const processFor = (unit: EcosystemTechnologyUnit) => {
  if (unit.id === 'tech') return ECOSYSTEM_PROCESSES.find((p) => p.slug === 'ai');
  return ECOSYSTEM_PROCESSES.find((p) => p.businessUnitIds.includes(unit.id));
};

const chipClass: Record<TechnologyStatus, string> = {
  LIVE: styles.chipLive,
  PARTIAL: styles.chipPartial,
  'IN DEVELOPMENT': styles.chipDev,
  ROADMAP: styles.chipRoad,
};
const dotColor: Record<TechnologyStatus, string> = {
  LIVE: '#34d399',
  PARTIAL: '#fbbf24',
  'IN DEVELOPMENT': '#7dd3fc',
  ROADMAP: 'rgba(255,255,255,.3)',
};

const onMove = (event: React.PointerEvent<HTMLElement>) => {
  const r = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--mx', `${event.clientX - r.left}px`);
  event.currentTarget.style.setProperty('--my', `${event.clientY - r.top}px`);
};

const UnitCard: React.FC<{ unit: EcosystemTechnologyUnit; es: boolean }> = ({ unit, es }) => {
  const logo = LOGOS[unit.icon];
  const process = processFor(unit);
  const productLinks = PRODUCT_LINKS[unit.id] ?? (unit.href ? [{ href: unit.href, es: 'Abrir', en: 'Open' }] : []);

  return (
    <article className={styles.card} onPointerMove={onMove}>
      <div className={styles.stage}>
        <EcosystemUnitArt unitId={unit.id} />
        <span className={styles.logo}>
          {logo ? (
            <Image src={logo.src} alt="" width={logo.w} height={logo.h} sizes="44px" className="object-contain" />
          ) : (
            FALLBACK_ICONS[unit.icon]
          )}
        </span>
        <span className={`${styles.chip} ${chipClass[unit.status]}`}>{unit.status}</span>
      </div>

      {unit.id === 'gastrobar' && <PisaoPhotoCover id="festival-patacon-equipo" aspect="16 / 10" sizes="(min-width: 1024px) 520px, 100vw" />}

      <div className={styles.body}>
        <div>
          <div className="mb-1 text-[11px] uppercase tracking-[0.1em] text-text-dim">{es ? unit.businessEs : unit.businessEn}</div>
          <h3 className="font-outfit text-xl font-semibold tracking-[-0.02em] text-white">{unit.name}</h3>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className={styles.panel}>
            <div className="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-[0.1em] text-text-dim"><Network size={13} className="text-accent/70" aria-hidden="true" />{es ? 'Problema operativo' : 'Operating problem'}</div>
            <p className="text-[13px] leading-relaxed text-text-muted">{es ? unit.operatingProblemEs : unit.operatingProblemEn}</p>
          </div>
          <div className={styles.panel}>
            <div className="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-[0.1em] text-text-dim"><ShieldCheck size={13} className="text-accent/70" aria-hidden="true" />{es ? 'Estado verificable' : 'Verified state'}</div>
            <p className="text-[13px] leading-relaxed text-text-muted">{es ? unit.currentStateEs : unit.currentStateEn}</p>
          </div>
        </div>

        <div>
          <div className="mb-2 text-[11px] uppercase tracking-[0.1em] text-text-dim">{es ? 'Capacidades' : 'Capabilities'}</div>
          <div className="space-y-1.5">
            {unit.capabilities.map((c) => (
              <div key={`${unit.id}-${c.nameEn}`} className={styles.cap}>
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dotColor[c.status] }} aria-hidden="true" />
                  <span className="truncate text-xs text-text-secondary">{es ? c.nameEs : c.nameEn}</span>
                </span>
                <span className="shrink-0 text-[11px] uppercase tracking-[0.08em] text-text-dim">{c.status}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {unit.osModules.map((m) => <span key={`${unit.id}-${m}`} className={styles.mod}>{m}</span>)}
        </div>

        {(productLinks.length > 0 || process) && (
          <nav className={styles.links} aria-label={`${unit.name}`}>
            {productLinks.map((l) => (
              l.external ? (
                <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className={styles.link}>{es ? l.es : l.en}<ArrowUpRight size={13} aria-hidden="true" /></a>
              ) : (
                <Link key={l.href} href={l.href} className={styles.link}>{es ? l.es : l.en}<ArrowUpRight size={13} aria-hidden="true" /></Link>
              )
            ))}
            {process && (
              <Link href={`/ecosystem/process/${process.slug}`} className={`${styles.link} ${styles.linkQuiet}`}>
                {es ? `Proceso: ${process.labelEs}` : `Process: ${process.labelEn}`}<ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            )}
          </nav>
        )}
      </div>
    </article>
  );
};

export const EcosystemUnitCards: React.FC = () => {
  const { locale } = useLanguage();
  const es = locale === 'es';
  return (
    <div className={styles.grid}>
      {ECOSYSTEM_TECHNOLOGY_UNITS.map((unit, index) => (
        <FadeInSection key={unit.id} delay={Math.min(0.02 + (index % 3) * 0.05, 0.15)} className="h-full">
          <UnitCard unit={unit} es={es} />
        </FadeInSection>
      ))}
    </div>
  );
};

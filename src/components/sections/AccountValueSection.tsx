'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  Beer,
  Building2,
  Code2,
  Fingerprint,
  Gift,
  Utensils,
  WalletCards,
} from 'lucide-react';

import { Container } from '@/components/ui';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { CTG_WALLET_URL } from '@/lib/constants';

export const AccountValueSection: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const { locale } = useLanguage();
  const es = locale === 'es';

  const businesses = [
    {
      icon: Utensils,
      sector: es ? 'Gastronomía' : 'Dining',
      name: 'PISÁO La casa del patacón',
      description: es ? 'Descubre su propuesta gastronómica en Cartagena.' : 'Discover its dining experience in Cartagena.',
      href: 'https://pisaogastrobar.com',
      external: true,
    },
    {
      icon: Beer,
      sector: es ? 'Bebidas' : 'Beverages',
      name: 'CTG Craft Beer®',
      description: es
        ? 'Explora los lotes de producción y consulta las condiciones para participar cuando se abra la financiación.'
        : 'Explore production batches and review the conditions for participating when funding opens.',
      href: '/inversion',
      note: es
        ? 'Cada lote tiene sus propias condiciones y riesgos. La rentabilidad no está garantizada.'
        : 'Each batch has its own terms and risks. Returns are not guaranteed.',
    },
    {
      icon: Building2,
      sector: es ? 'Hospitalidad' : 'Hospitality',
      name: 'CTG Suites',
      description: es ? 'Conoce nuestra propuesta de alojamiento.' : 'Discover our accommodation offering.',
    },
    {
      icon: Code2,
      sector: es ? 'Tecnología' : 'Technology',
      name: es ? 'Desarrollo y Software' : 'Development and Software',
      description: es
        ? 'Explora nuestros proyectos de software: World Makers, New Vets Care App, MyLearning y VÉRTICE.'
        : 'Explore our software projects: World Makers, New Vets Care App, MyLearning and VÉRTICE.',
      href: '#desarrollo-tecnologico',
    },
    {
      icon: WalletCards,
      sector: es ? 'Tu cuenta' : 'Your account',
      name: es ? 'Wallet y actividad' : 'Wallet and activity',
      description: es ? 'Consulta tu saldo y movimientos en CTG One Wallet.' : 'Review your balance and transactions in CTG One Wallet.',
      href: '/wallet',
    },
  ];

  const quickLinks = es
    ? [
        { href: '/wallet', label: 'Explorar Wallet' },
        { href: CTG_WALLET_URL, label: 'Abrir CTG Wallet' },
        { href: '/ecosystem', label: 'Ver servicios' },
        { href: '#desarrollo-tecnologico', label: 'Desarrollo tecnológico' },
        { href: 'https://vertice.ctgone.com', label: 'Conocer VÉRTICE', external: true },
        { href: '/jpvalderrama/learningcenter', label: 'Explorar educación' },
      ]
    : [
        { href: '/wallet', label: 'Explore Wallet' },
        { href: CTG_WALLET_URL, label: 'Open CTG Wallet' },
        { href: '/ecosystem', label: 'View services' },
        { href: '#desarrollo-tecnologico', label: 'Technology development' },
        { href: 'https://vertice.ctgone.com', label: 'Explore VÉRTICE', external: true },
        { href: '/jpvalderrama/learningcenter', label: 'Explore education' },
      ];

  return (
    <section
      className="relative overflow-hidden border-y border-white/[0.06] bg-[#04070b] py-16 sm:py-20 md:py-24"
      aria-labelledby="account-value-title"
    >
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(circle at 18% 20%, rgba(214,174,86,.09), transparent 28%), radial-gradient(circle at 82% 76%, rgba(36,140,255,.07), transparent 30%)',
        }}
      />

      <Container size="large" className="relative z-10">
        <FadeInSection>
          <div className="grid gap-8 lg:grid-cols-[0.82fr_1.18fr] lg:items-end lg:gap-12">
            <div>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#d6ae56]/25 bg-[#d6ae56]/[0.055] px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#f1c75b]">
                <Fingerprint size={14} aria-hidden="true" />
                {es ? 'Valor de tu cuenta' : 'Your account value'}
              </div>
              <h2
                id="account-value-title"
                className="max-w-[720px] font-outfit text-4xl font-semibold leading-[0.98] tracking-[-0.045em] text-white sm:text-5xl md:text-6xl"
              >
                {es ? '¿Qué puedes hacer con tu cuenta?' : 'What can you do with your account?'}
              </h2>
            </div>

            <div className="max-w-2xl lg:justify-self-end">
              <p className="text-base leading-relaxed text-white/68 sm:text-lg">
                {es
                  ? 'Explora oportunidades de inversión, descubre los productos y servicios de nuestras marcas y consulta tu actividad desde tu cuenta CTG One.'
                  : 'Explore investment opportunities, discover products and services from our brands, and review your activity from your CTG One account.'}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                {isLoading ? (
                  <span
                    aria-live="polite"
                    className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#d6ae56]/20 bg-[#d6ae56]/[0.04] px-5 text-sm font-semibold text-[#d6ae56]/70"
                  >
                    {es ? 'Comprobando tu cuenta…' : 'Checking your account…'}
                  </span>
                ) : (
                  <Link
                    href={isAuthenticated ? '/dashboard' : '/registro'}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#d6ae56] px-5 text-sm font-semibold text-[#080b10] transition hover:-translate-y-0.5 hover:bg-[#f1c75b]"
                  >
                    {isAuthenticated ? (es ? 'Ir a mi cuenta' : 'Go to my account') : (es ? 'Crear mi cuenta' : 'Create my account')}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </Link>
                )}
                <Link
                  href="/inversion"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.025] px-5 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:border-[#d6ae56]/35 hover:bg-white/[0.05]"
                >
                  {es ? 'Ver oportunidades de inversión' : 'View investment opportunities'}
                </Link>
              </div>
            </div>
          </div>
        </FadeInSection>

        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {businesses.map(({ icon: Icon, sector, name, description, href, external, note }, index) => (
            <FadeInSection key={name} delay={0.04 * index}>
              <article className="h-full rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#d6ae56]/20 bg-[#d6ae56]/[0.05] text-[#f1c75b]">
                    <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                  <span className="text-xs font-semibold text-[#f1c75b]">{sector}</span>
                </div>
                <h3 className="mt-5 font-outfit text-xl font-semibold tracking-[-0.025em] text-white">
                  {href ? (
                    <Link
                      href={href}
                      target={external ? '_blank' : undefined}
                      rel={external ? 'noopener noreferrer' : undefined}
                      className="underline decoration-[#d6ae56]/60 underline-offset-4 hover:text-[#f1c75b]"
                    >
                      {name}
                    </Link>
                  ) : name}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-white/68">{description}</p>
                {note && <p className="mt-3 text-xs leading-relaxed text-white/60">{note}</p>}
              </article>
            </FadeInSection>
          ))}
        </div>

        <FadeInSection delay={0.16}>
          <nav
            aria-label={es ? 'Accesos rápidos de CTG One' : 'CTG One quick access'}
            className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
          >
            {quickLinks.map(({ href, label, external }) => {
              const classes = 'group inline-flex min-h-11 items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.018] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/68 transition hover:-translate-y-0.5 hover:border-[#d6ae56]/28 hover:bg-white/[0.035] hover:text-white';
              const content = (
                <>
                  <span>{label}</span>
                  <ArrowUpRight size={13} className="shrink-0 text-[#f1c75b] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
                </>
              );

              return external ? (
                <a key={label} href={href} target="_blank" rel="noopener noreferrer" className={classes}>
                  {content}
                </a>
              ) : (
                <Link key={label} href={href} className={classes}>
                  {content}
                </Link>
              );
            })}
          </nav>
        </FadeInSection>

        <FadeInSection delay={0.18}>
          <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-[#248cff]/15 bg-[#248cff]/[0.035] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#248cff]/20 bg-[#248cff]/[0.06] text-[#78baff]">
                <Gift size={18} strokeWidth={1.5} aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">CTG Rewards</p>
                <p className="mt-1 max-w-3xl text-xs leading-relaxed text-white/48 sm:text-sm">
                  {es
                    ? 'CTG Rewards ya tiene Foundation v1 en desarrollo: tu cuenta off-chain y la trazabilidad existen, pero todavía no hay acumulación ni redención comercial activas.'
                    : 'CTG Rewards now has Foundation v1 in development: the off-chain account and audit foundation exist, but commercial earning and redemption are still inactive.'}
                </p>
              </div>
            </div>
            <Link href="/rewards" className="inline-flex min-h-11 shrink-0 items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#78baff] hover:text-white">
              {es ? 'Ver desarrollo' : 'View development'} <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </FadeInSection>
      </Container>
    </section>
  );
};

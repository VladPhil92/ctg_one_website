'use client';

import { CopAccountReadPanel } from '@/components/dashboard/CopAccountReadPanel';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, BarChart3, CircleHelp, HandCoins, Home, Landmark, Menu, ShieldCheck, UserRound, WalletCards, AlertTriangle, RefreshCw, Settings2 } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { useLanguage } from '@/contexts/LanguageContext';
import { useDashboardPreferences } from '@/contexts/DashboardPreferencesContext';
import { useAuth } from '@/contexts/AuthContext';
import type { DashboardAdminEntry } from '@/lib/auth/dashboard-access';
import { DashboardFinancialSync } from './DashboardFinancialSync';
import { DashboardSectionPlaceholder } from './DashboardSkeleton';
import { DASHBOARD_HERO_IMAGE } from '@/data/dashboardHeroImage';
import { useDashboardFinancial } from '@/hooks/useDashboardFinancial';
import { useEducationActivationSummary } from '@/hooks/useEducationActivationSummary';
import { buildAccountActivationPlan } from '@/lib/account/activation';
import { AccountNextAction } from './AccountNextAction';
import { AccountGuide } from './AccountGuide';
import { buildAccountGuide } from '@/lib/account/account-guide';
import { DashboardShortcuts } from './DashboardShortcuts';
import { DashboardQuickActions } from './DashboardQuickActions';
import { DashboardCreditBanner } from './DashboardCreditBanner';
import { DashboardMobileMenu } from './DashboardMobileMenu';
import { DashboardNotificationInbox } from './DashboardNotificationInbox';
import { StatusNoticesPanel } from './StatusNoticesPanel';
import { ActivityBell } from './ActivityBell';
import { DashboardTopupPreview } from './DashboardTopupPreview';
import { DashboardInterestPreview } from './DashboardInterestPreview';
import { DashboardAttentionPanel } from './DashboardAttentionPanel';
import { buildDashboardAttention } from '@/lib/account/dashboard-attention';
import { buildDashboardShortcuts } from '@/lib/account/dashboard-shortcuts';
import { formatCents } from '@/lib/format';
import { buildInvestmentGrowth } from '@/lib/account/investment-growth';
import { InvestmentGrowthCard } from './InvestmentGrowthCard';
import visual from './DashboardVisual.module.css';

const InvestmentRoutes = dynamic(() => import('./InvestmentRoutes').then(module => module.InvestmentRoutes), {
  loading: () => <section aria-label="Oportunidades de inversión"><Link href="/dashboard/invertir" prefetch={false}>Explorar oportunidades de inversión</Link></section>,
});

// Below-the-fold panels load after the first paint; placeholders reserve height to avoid layout shift.
const DashboardFinancialActivity = dynamic(() => import('./DashboardFinancialActivity').then(module => module.DashboardFinancialActivity), {
  loading: () => <DashboardSectionPlaceholder label="Cargando actividad reciente" minHeight={220} />,
});
const DashboardSecurityOverview = dynamic(() => import('./DashboardSecurityOverview').then(module => module.DashboardSecurityOverview), {
  loading: () => <DashboardSectionPlaceholder label="Cargando seguridad de la cuenta" minHeight={140} />,
});

const navigation = [
  { href: '/dashboard', label: 'Inicio', hint: 'Tu resumen de hoy', area: 'home', icon: Home },
  { href: '/dashboard/creditos', label: 'Créditos', hint: 'Libranza con Vantage', area: 'money', icon: HandCoins },
  { href: '/dashboard/invertir', label: 'Invertir', hint: 'Haz crecer tu dinero', area: 'invest', icon: Landmark },
  { href: '/dashboard/portafolio', label: 'Mi portafolio', hint: 'Lo que ya tienes', area: 'portfolio', icon: BarChart3 },
  { href: '/dashboard/wallet', label: 'Mi dinero', hint: 'Saldo y movimientos', area: 'money', icon: WalletCards },
  { href: '/dashboard/seguridad/mfa', label: 'Mi cuenta', hint: 'Perfil y seguridad', area: 'identity', icon: UserRound },
];

export default function InvestorDashboard({ adminEntry = null, adminUserId = null }: {
  adminEntry?: DashboardAdminEntry; adminUserId?: string | null;
} = {}) {
  const { locale } = useLanguage();
  const { preferences } = useDashboardPreferences();
  const { userId, profile, isAuthenticated, isLoading, signOut, refreshProfile } = useAuth();
  const { snapshot, status: financialStatus, refresh: refreshFinancial } = useDashboardFinancial();
  const walletState = financialStatus === 'ready' ? snapshot!.wallet.state : financialStatus;
  const investmentState = financialStatus === 'ready' ? snapshot!.investment.state : financialStatus;
  const transactionState = financialStatus === 'ready' ? snapshot!.activity.state : financialStatus;
  const wallet = snapshot?.wallet.state === 'ready' ? snapshot.wallet.data : null;
  const investment = snapshot?.investment.state === 'ready' ? snapshot.investment.data : null;
  const activity = snapshot?.activity.state === 'ready' ? snapshot.activity.data : [];
  const { summary: education, refresh: refreshEducation } = useEducationActivationSummary();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const [retrying, setRetrying] = useState(false);
  const adminAccess = adminEntry && adminUserId === userId ? adminEntry : null;

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace('/iniciar-sesion?next=/dashboard');
  }, [isLoading, isAuthenticated, router]);

  if (isLoading) return <div className="min-h-screen bg-[#080a0c] p-8 text-white">Cargando tu cuenta…</div>;
  if (!isAuthenticated) return null;
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || 'Usuario';
  const balance = walletState === 'error' ? 'No disponible' : walletState === 'loading' ? 'Cargando…' : wallet ? formatCents(wallet.availableCents, wallet.currency) : 'Sin Wallet vinculada';
  const financing = snapshot?.privateFinancing?.state === 'ready' ? snapshot.privateFinancing.data : null;
  const totalInvested = investment && financing ? investment.committedCents + financing.investedCents : null;
  const invested = investmentState === 'error' ? 'No disponible' : investmentState === 'loading' ? 'Cargando…' : totalInvested !== null && Number.isSafeInteger(totalInvested) ? formatCents(totalInvested, 'COP') : 'No disponible';
  const growth = investment && financing ? buildInvestmentGrowth({ lotsCommittedCents: investment.committedCents, mutuoInvestedCents: financing.investedCents, interestPaidCents: financing.interestPaidCents, interestRemainingCents: financing.interestRemainingCents, interestTimeline: financing.interestTimeline }) : null;
  const hasError = [walletState, investmentState, transactionState, education.state].includes('error');
  const contextsLoading = [walletState, investmentState, transactionState, education.state].includes('loading');
  const activation = buildAccountActivationPlan({
    hasProfile: Boolean(profile),
    hasCompleteProfile: Boolean(profile?.full_name?.trim() && profile?.email),
    kycStatus: profile?.kyc_status ?? 'not_submitted',
    walletState,
    walletReady: Boolean(wallet),
    transactionState,
    transactionCount: activity.filter(item => item.category === 'wallet').length,
    investmentState,
    investmentAllocationCount: investment?.allocationCount ?? 0,
    education,
  });

  const accountGuide = buildAccountGuide({
    hasCompleteProfile: Boolean(profile?.full_name?.trim() && profile?.email),
    kycStatus: profile?.kyc_status ?? 'not_submitted',
    walletState, walletReady: Boolean(wallet),
    transactionState, transactionCount: activity.filter(item => item.category === 'wallet').length,
    investmentState, investmentCount: (investment?.allocationCount ?? 0) + (financing?.positions.length ?? 0),
  });

  const attention = buildDashboardAttention({
    kyc: profile?.kyc_status ?? null, education,
    financialState: [walletState, investmentState, transactionState].includes('error') ? 'error' : financialStatus,
  });

  const shortcuts = buildDashboardShortcuts({
    kyc: profile?.kyc_status ?? null, walletState, hasWallet: Boolean(wallet),
    investmentState, allocationCount: investment?.allocationCount ?? 0, education,
  });

  async function retry() {
    setRetrying(true);
    try { await Promise.allSettled([refreshFinancial(), refreshEducation(), refreshProfile()]); }
    finally { setRetrying(false); }
  }

  const links = (
    <>
      {navigation.map(({ href, label, hint, area, icon: Icon }) => (
        <Link data-dash-nav data-area={area} key={href} href={href} onClick={() => setMenuOpen(false)}
          aria-current={href === '/dashboard' ? 'page' : undefined}
          className={`flex min-h-[52px] items-center gap-3 rounded-xl px-3 text-sm font-medium ${href === '/dashboard' ? 'text-[#f0c668]' : 'text-white/75 hover:text-white'}`}>
          <span data-dash-nav-icon className="grid h-9 w-9 flex-none place-items-center rounded-lg"><Icon size={19} aria-hidden="true" /></span>
          <span className="min-w-0 leading-tight"><span className="block">{label}</span><span data-dash-nav-hint className="mt-0.5 block text-[11px] font-normal text-white/50">{hint}</span></span>
        </Link>
      ))}
      <Link data-dash-nav href="/dashboard/preferencias" onClick={closeMenu} prefetch={false} className="flex min-h-11 items-center gap-3 px-3 text-sm text-white/70"><Settings2 size={19} /> Preferencias</Link>
      <Link data-dash-nav href="/dashboard/documentos" prefetch={false} onClick={closeMenu} className="flex min-h-11 items-center gap-3 px-3 text-sm text-white/70">Mis documentos</Link>
      <Link data-dash-nav href="/contact" onClick={closeMenu} className="flex min-h-11 items-center gap-3 px-3 text-sm text-white/65"><CircleHelp size={19} /> Ayuda</Link>
      {adminAccess ? (<Link data-dash-nav href="/admin" onClick={closeMenu} prefetch={false} className="flex min-h-11 items-center gap-3 px-3 text-sm text-[#e3b653]"><ShieldCheck size={19} /> {adminAccess === 'superadmin' ? 'Volver a Superadmin' : 'Volver a administración'}</Link>) : null}
      <button type="button" onClick={() => void signOut()} className="min-h-11 px-3 text-left text-sm text-white/65">Cerrar sesión</button>
    </>
  );

  return (
    <div data-density={preferences.density} className={`${visual.shell} min-h-screen text-white`}>
      <a href="#dashboard-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-[#e3b653] focus:px-4 focus:py-3 focus:font-semibold focus:text-[#171207]">Saltar al contenido principal</a>
      <aside className="fixed inset-y-0 left-0 hidden w-[230px] flex-col border-r border-white/10 p-4 lg:flex">
        <div className="px-2 py-3"><BrandLogo priority /></div>
        <nav aria-label="Navegación principal" className="mt-7 flex flex-col gap-1">{links}</nav>
      </aside>
      <div className="pb-20 lg:ml-[230px] lg:pb-0">
        <header className="flex min-h-16 items-center justify-between border-b border-white/10 px-4 sm:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <button ref={menuTrigger} type="button" aria-expanded={menuOpen} aria-haspopup="dialog" onClick={() => setMenuOpen(true)} aria-label="Abrir menú" className="grid h-11 w-11 place-items-center"><Menu size={21} /></button>
            <BrandLogo compact />
          </div>
          <span className="hidden text-sm text-white/55 lg:block">Mi espacio</span>
          <div className="flex items-center gap-1">
            {userId && <ActivityBell key={`bell-${userId}`} userId={userId} />}
            <Link href="/dashboard/seguridad/mfa" className="flex min-h-11 items-center gap-2 text-sm text-white/75"><UserRound size={18} /> {firstName}</Link>
          </div>
        </header>
        {menuOpen && <DashboardMobileMenu onClose={closeMenu} trigger={menuTrigger}>{links}</DashboardMobileMenu>}
        <main data-dash-main id="dashboard-main" tabIndex={-1} className={`mx-auto max-w-[1200px] px-4 py-7 sm:px-8 sm:py-10 ${preferences.density === "compact" ? "space-y-4" : "space-y-8"}`}>
          <section data-dash-hero className="relative isolate overflow-hidden rounded-2xl border border-white/10 bg-[#101315] px-5 py-8 sm:px-8 sm:py-10"
            style={{ backgroundImage: `linear-gradient(90deg,rgba(8,10,12,.96) 0%,rgba(8,10,12,.8) 38%,rgba(8,10,12,.27) 75%,rgba(8,10,12,.38) 100%),url('${DASHBOARD_HERO_IMAGE}')`, backgroundSize: 'cover', backgroundPosition: 'center 52%' }}>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[.16em] text-[#e3b653]">CTG One</p>
            <h1 className="font-outfit text-4xl font-semibold tracking-tight sm:text-5xl"><span data-no-translate>{locale === 'es' ? 'Hola' : 'Hello'}, {firstName}</span><span className="text-[#e3b653]">.</span></h1>
            <p className="mt-3 max-w-md text-sm leading-6 text-white/80 sm:text-base">Tu dinero y tus oportunidades de inversión.</p>
          </section>
          <DashboardQuickActions />
          <DashboardCreditBanner />
          {contextsLoading
            ? <p role="status" className="text-sm text-white/65">Sincronizando el estado de tu cuenta…</p>
            : <AccountNextAction plan={activation} dataIncomplete={hasError} onRetry={() => void retry()} retrying={retrying} />}
          {!contextsLoading && <AccountGuide guide={accountGuide} />}
          {hasError && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/30 p-4 text-sm text-amber-200">
            <AlertTriangle size={18} /> No pudimos cargar todos los datos de tu cuenta.
            <button type="button" onClick={() => void retry()} disabled={retrying} className="inline-flex items-center gap-2 font-semibold"><RefreshCw size={15} /> {retrying ? 'Reintentando…' : 'Reintentar'}</button>
          </div>}
          <section aria-label="Resumen financiero">
            <DashboardFinancialSync asOf={snapshot?.asOf} loading={financialStatus === 'loading'} onRefresh={() => void refreshFinancial()} />
            <div className="grid gap-3 sm:grid-cols-2">
            <div data-dash-card data-dash-surface data-dash-financial-card data-dash-accent data-area="money" className="rounded-2xl border border-white/10 bg-[#101315] p-5">
              <p className="flex items-center gap-2 text-sm text-white/65"><span data-dash-icon className="grid h-8 w-8 place-items-center rounded-lg"><WalletCards size={16} aria-hidden="true" /></span>Saldo disponible</p><p className="mt-2 break-words font-outfit text-3xl font-semibold">{balance}</p>
              <Link data-dash-primary href="/dashboard/depositos" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]">Agregar fondos</Link>
              <CopAccountReadPanel account={snapshot?.copAccount} />
              {userId && <DashboardTopupPreview key={userId} userId={userId} />}
            </div>
            <div data-dash-card data-dash-surface data-dash-financial-card data-dash-accent data-area="invest" className="rounded-2xl border border-white/10 bg-[#101315] p-5">
              <p className="mb-3 flex items-center gap-2 text-sm text-white/65"><span data-dash-icon className="grid h-8 w-8 place-items-center rounded-lg"><BarChart3 size={16} aria-hidden="true" /></span>Mi inversión</p>
              {growth ? <InvestmentGrowthCard growth={growth} /> : <>
                <p className="text-sm text-white/65">Capital invertido acumulado</p><p className="mt-1 break-words font-outfit text-3xl font-semibold">{invested}</p>
                <p className="mt-2 text-xs text-white/65">Lotes: {investment ? formatCents(investment.committedCents, 'COP') : 'No disponible'} · Mutuos: {financing ? formatCents(financing.investedCents, 'COP') : 'No disponible'}</p>
              </>}
              <Link data-dash-link href="/dashboard/portafolio" prefetch={false} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]">Ver portafolio <ArrowRight size={16} /></Link>
            </div>
            </div>
          </section>
          {userId && <StatusNoticesPanel key={`notices-${userId}`} userId={userId} />}
          <div className="grid items-start gap-3 xl:grid-cols-2">
            {preferences.notificationPreview ? <DashboardNotificationInbox key={userId ?? "anonymous"} userId={userId} /> : <details className="rounded-xl border border-white/10 p-4"><summary className="cursor-pointer text-[#e3b653]">Notificaciones</summary><DashboardNotificationInbox key={userId ?? "anonymous"} userId={userId} /></details>}
            {userId && <DashboardInterestPreview key={`interest-${userId}`} userId={userId} />}
          </div>
          <DashboardAttentionPanel items={attention} loading={contextsLoading} onRefresh={() => void retry()} />
          <DashboardShortcuts shortcuts={shortcuts} />
          <DashboardFinancialActivity activity={snapshot?.activity} loading={financialStatus === 'loading'} retry={() => void retry()} />
          <DashboardSecurityOverview userId={userId} />
          <InvestmentRoutes />
          <div className="flex flex-wrap gap-5 text-sm text-white/65">
            <Link data-dash-link href="/dashboard/documentos" prefetch={false}>Mis documentos</Link><Link data-dash-link href="/dashboard/participacion">Mi participación</Link><Link data-dash-link href="/dashboard/transparencia">Transparencia</Link><Link data-dash-link href="/dashboard/accelerate">Referidos</Link><Link data-dash-link href="/dashboard/educacion">Educación</Link><Link data-dash-link href="/products">Productos y servicios</Link>
          </div>
        </main>
      </div>
      <nav aria-label="Navegación móvil" className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-6 border-t border-white/10 bg-[#101315] px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">
        {navigation.map(({ href, label, area, icon: Icon }) => <Link data-dash-tab data-area={area} key={href} href={href} aria-current={href === '/dashboard' ? 'page' : undefined} className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] ${href === '/dashboard' ? 'text-[#e3b653]' : 'text-white/65'}`}>
          <Icon size={20} aria-hidden="true" />{label === 'Mi portafolio' ? 'Portafolio' : label === 'Mi dinero' ? 'Dinero' : label === 'Mi cuenta' ? 'Cuenta' : label}
        </Link>)}
      </nav>
    </div>
  );
}

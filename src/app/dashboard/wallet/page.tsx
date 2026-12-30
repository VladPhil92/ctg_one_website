'use client';

import { useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CircleDollarSign,
  ExternalLink,
  Link2,
  Radar,
  RefreshCw,
  ShieldCheck,
  WalletCards,
} from 'lucide-react';

import { Navbar } from '@/components/Navbar';
import { Container } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { formatCents } from '@/lib/format';
import {
  type WalletOverviewActivityItem,
} from '@/lib/wallet/domain';
import Link from 'next/link';

import { useWalletOverview } from '@/hooks/useWalletOverview';
import { CopAccountReadPanel } from '@/components/dashboard/CopAccountReadPanel';
import { DashboardServiceMaturity } from '@/components/dashboard/DashboardServiceMaturity';
import { AnimatedAmount, AnimatedCount } from '@/components/dashboard/AnimatedAmount';
import { WalletWithdrawalPanel } from '@/components/dashboard/WalletWithdrawalPanel';
import { EmptyState } from '@/components/dashboard/AreaIllustrations';
import { TapButton } from '@/components/dashboard/TapButton';
import { WalletActivityChart } from '@/components/dashboard/WalletActivityChart';
import visual from '@/components/dashboard/AreaVisual.module.css';

function activityLabel(item: WalletOverviewActivityItem) {
  if (item.source === 'wallet_intent') return item.kind.replaceAll('_', ' ');
  if (item.kind === 'deposit') return 'Recarga de cuenta';
  return item.kind.replaceAll('_', ' ');
}

function activityAmount(item: WalletOverviewActivityItem) {
  // Polygon asset amounts are base units, not fiat cents.
  if (item.amountCents === null || (item.source === 'wallet_intent' && item.rail === 'polygon')
    || !/^[A-Z]{3}$/.test(item.currency)) return '—';
  return formatCents(item.amountCents, item.currency || 'COP');
}

export default function WalletDashboardPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const { state, refresh } = useWalletOverview();

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace('/iniciar-sesion?next=/dashboard/wallet');
    }
  }, [authLoading, isAuthenticated, router]);

  const overview = state.status === 'ready' ? state.data : null;
  const primaryEvm = useMemo(
    () => overview?.identity?.status === 'verified'
      ? overview.externalAccounts.find(
          (account) =>
            account.chainFamily === 'evm' &&
            account.status === 'verified' &&
            account.isPrimary,
        ) ?? null
      : null,
    [overview],
  );
  const polygonPositions = overview?.blockchain?.positions ?? [];
  const financing = overview?.financialIntegration?.privateFinancing;
  const cards = overview?.financialIntegration?.cards;

  if (authLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#030303] text-white">
        <div className="w-16 h-16 rounded-full border border-accent/50 flex items-center justify-center">
          <Radar className="text-accent animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div data-area="money" className={`${visual.area} min-h-screen bg-[#030303] text-white`}>
      <Navbar />
      <main className="pt-24 pb-20">
        <Container>
          <div className={`${visual.rise} flex flex-wrap items-center justify-between gap-4 mb-6`}>
            <div>
              <TapButton
                onClick={() => router.push('/dashboard')}
                className="inline-flex items-center gap-2 min-h-11 rounded-lg px-1 text-xs text-white/55 hover:text-white transition-colors mb-2"
              >
                <ArrowLeft size={14} /> Volver al Personal OS
              </TapButton>
              <div className="flex flex-wrap items-center gap-2"><p className={`${visual.tint} text-[10px] tracking-[.24em] font-semibold`}>CTG ONE / CANONICAL WALLET</p><DashboardServiceMaturity service="wallet" /></div>
              <h1 className="font-semibold tracking-[-.04em] text-4xl sm:text-5xl mt-2">Tu cuenta CTG One</h1>
              <p className="text-sm text-white/55 max-w-3xl mt-3 leading-6">
                Consulta tu saldo, inversiones y tarjetas desde una misma cuenta. Los activos digitales y el capital invertido no forman parte del saldo disponible.
              </p>
            </div>
            <TapButton
              onClick={refresh}
              disabled={state.status === 'loading'}
              className="inline-flex items-center gap-2 min-h-11 px-4 rounded-xl border border-white/10 bg-white/[.035] text-xs text-white/70 hover:text-white disabled:opacity-50"
            >
              <RefreshCw size={14} className={state.status === 'loading' ? 'animate-spin' : ''} /> Sincronizar
            </TapButton>
          </div>

          {state.status === 'error' && (
            <div role="alert" className="rounded-2xl border border-red-400/20 bg-red-400/[.06] p-5 mb-6">
              <p className="text-sm text-red-200">No fue posible sincronizar tu billetera. Intenta nuevamente.</p>
            </div>
          )}

          <section className={`${visual.rise} grid lg:grid-cols-3 gap-4 mb-6`}>
            <article className={`${visual.card} ${visual.hero} p-5`}>
              <div className="flex items-center justify-between">
                <WalletCards size={18} className={visual.tint} />
                <span className="text-[9px] tracking-[.18em] text-white/55">CTG LEDGER</span>
              </div>
              <p className="text-[10px] tracking-[.16em] text-white/55 uppercase mt-7">Saldo disponible</p>
              <p className={`${visual.amount} text-3xl font-semibold tracking-[-.035em] mt-2`}>
                {overview ? <AnimatedAmount cents={overview.balance.availableBalanceCents} currency={overview.balance.currency} /> : '—'}
              </p>
              <p className="text-[10px] text-white/55 mt-3">Autoridad: {overview?.balance.authority ?? 'sin confirmar'}</p>
              <CopAccountReadPanel account={overview?.copAccount} />
            </article>

            <article className={`${visual.card} p-5`}>
              <div className="flex items-center justify-between">
                <CircleDollarSign size={18} className={visual.tint} />
                <span className="text-[9px] tracking-[.18em] text-white/55">POLYGON / 137</span>
              </div>
              <p className="text-[10px] tracking-[.16em] text-white/55 uppercase mt-7">Activos on-chain</p>
              <p className={`${visual.amount} text-3xl font-semibold tracking-[-.035em] mt-2`}>{overview ? <AnimatedCount value={polygonPositions.length} /> : '—'}</p>
              <p className="text-[10px] text-white/55 mt-3">Estado: {overview ? overview.blockchain?.status ?? 'sin enlace verificado' : 'sin confirmar'}</p>
            </article>

            <article className={`${visual.card} p-5`}>
              <div className="flex items-center justify-between">
                <Link2 size={18} className={visual.tint} />
                <span className="text-[9px] tracking-[.18em] text-white/55">IDENTITY LINK</span>
              </div>
              <p className="text-[10px] tracking-[.16em] text-white/55 uppercase mt-7">Wallet EVM primaria</p>
              <p className="font-mono text-sm mt-3 break-all text-white/75">{overview ? primaryEvm?.address ?? 'Aún no vinculada' : 'Estado sin confirmar'}</p>
              <p className="text-[10px] text-white/55 mt-3">Privy: {overview ? overview.identity?.status ?? 'sin vínculo canónico' : 'sin confirmar'}</p>
            </article>
          </section>

          {overview && (
            <section className={`${visual.rise} grid md:grid-cols-2 gap-4 mb-6`} aria-label="Inversiones y tarjetas">
              <article className={`${visual.card} p-5`}>
                <h2 className="text-lg font-semibold">Financiamiento privado · PISÁO</h2>
                {financing?.state === 'ready' ? (
                  <dl className="grid grid-cols-2 gap-3 mt-4">
                    <div><dt className="text-xs text-white/50">Capital pendiente de devolución</dt><dd className="font-semibold mt-1">{formatCents(financing.outstandingCents, 'COP')}</dd></div>
                    <div><dt className="text-xs text-white/50">Intereses registrados como pagados</dt><dd className="font-semibold mt-1">{formatCents(financing.interestPaidCents, 'COP')}</dd></div>
                  </dl>
                ) : <p className="text-sm mt-3 text-white/50">No fue posible consultar las inversiones.</p>}
                <p className="text-xs mt-4 text-white/50">Estos valores contractuales no aumentan el saldo de la Wallet. Solo un abono conciliado es disponible.</p>
                <Link href="/dashboard/inversion" className={`${visual.tint} inline-block mt-3 text-sm`}>Consultar inversiones</Link>
              </article>
              <article className={`${visual.card} p-5`}>
                <h2 className="text-lg font-semibold">Tarjetas CTG One</h2>
                <p className="text-sm mt-4 text-white/70">{cards?.state === 'waitlist'
                  ? cards.joined ? 'Estás en la lista de espera.' : 'Lista de espera disponible en la página de inicio.'
                  : 'Estado de la lista de espera no disponible.'}</p>
                <p className="text-xs mt-3 text-white/50">La emisión y los pagos con tarjetas aún no están habilitados.</p>
              </article>
            </section>
          )}

          <section className={`${visual.rise} grid xl:grid-cols-[.9fr_1.1fr] gap-4 mb-6`}>
            <article className={`${visual.card} overflow-hidden`}>
              <header className="p-5 border-b border-white/[.07] flex items-center justify-between">
                <div>
                  <p className="text-[9px] tracking-[.2em] text-white/55">DIGITAL ASSETS</p>
                  <h2 className="text-xl font-semibold mt-1">Portfolio Polygon</h2>
                </div>
                <ShieldCheck size={18} className={visual.tint} />
              </header>
              <div className="p-5">
                {state.status === 'loading' && <p className="text-sm text-white/55">Leyendo cadena...</p>}
                {overview && polygonPositions.length === 0 && (
                  <EmptyState kind="chain" title="No hay posiciones disponibles o la lectura blockchain está degradada." />
                )}
                <div className="space-y-2">
                  {polygonPositions.map((position) => (
                    <div key={`${position.assetKind}:${position.assetAddress ?? 'native'}`} className="flex items-center justify-between gap-4 rounded-xl border border-white/[.07] px-4 py-3">
                      <div>
                        <p className="font-medium">{position.symbol}</p>
                        <p className="text-[10px] text-white/55 mt-1">Autoridad: blockchain · Polygon</p>
                      </div>
                      <p className={`${visual.tint} font-mono text-sm`}>{position.formattedBalance}</p>
                    </div>
                  ))}
                </div>
              </div>
            </article>

            <article className={`${visual.card} overflow-hidden`}>
              <header className="p-5 border-b border-white/[.07] flex items-center justify-between">
                <div>
                  <p className="text-[9px] tracking-[.2em] text-white/55">UNIFIED HISTORY</p>
                  <h2 className="text-xl font-semibold mt-1">Actividad canónica</h2>
                </div>
                <Activity size={18} className={visual.tint} />
              </header>
              <div className="p-5">
                {state.status === 'loading' && <p className="text-sm text-white/55">Sincronizando actividad...</p>}
                {overview && overview.activity.length === 0 && <EmptyState kind="activity" title="Aún no hay movimientos normalizados." />}
                {overview && <WalletActivityChart items={overview.activity} />}
                <div className="space-y-1">
                  {overview?.activity.slice(0, 20).map((item) => (
                    <div key={`${item.source}:${item.id}`} className="grid grid-cols-[1fr_auto] gap-4 py-3 border-b border-white/[.06] last:border-0">
                      <div>
                        <p className="text-sm capitalize">{activityLabel(item)}</p>
                        <p className="text-[10px] text-white/55 mt-1">
                          {item.source} · {item.rail ?? 'internal'} · {item.currency} · {item.status} · {new Date(item.occurredAt).toLocaleString('es-CO')}
                        </p>
                      </div>
                      <p className={`${visual.tint} font-mono text-xs self-center`}>{activityAmount(item)}</p>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          </section>

          <WalletWithdrawalPanel availableCents={overview?.balance.availableBalanceCents ?? null} onChanged={refresh} />

          <section className={`${visual.rise} grid sm:grid-cols-4 gap-3`}>
            <Link href="/dashboard/depositos" className={`${visual.card} ${visual.tap} p-4 block`}>
              <p className="text-sm font-medium">Añadir fondos</p>
              <p className="text-xs text-white/55 mt-1">Canales COP reconciliados</p>
              <ArrowRight size={14} className={`${visual.tint} mt-4`} />
            </Link>
            <Link href="/dashboard/inversion" className={`${visual.card} ${visual.tap} p-4 block`}>
              <p className="text-sm font-medium">Inversiones</p>
              <p className="text-xs text-white/55 mt-1">Ledger contractual independiente</p>
              <ArrowRight size={14} className={`${visual.tint} mt-4`} />
            </Link>
            <Link href="/dashboard/creditos" className={`${visual.card} ${visual.tap} p-4 block`}>
              <p className="text-sm font-medium">Créditos Vantage</p>
              <p className="text-xs text-white/55 mt-1">Libranza; se desembolsa en tu cuenta de pagaduría</p>
              <ArrowRight size={14} className={`${visual.tint} mt-4`} />
            </Link>
            <Link href="/dashboard/kyc" className={`${visual.card} ${visual.tap} p-4 block`}>
              <p className="text-sm font-medium">Identidad</p>
              <p className="text-xs text-white/55 mt-1">KYC y vínculo de wallet</p>
              <ExternalLink size={14} className={`${visual.tint} mt-4`} />
            </Link>
          </section>

          <p className="text-[10px] text-white/55 mt-6 leading-5">
            Esta fase es de lectura para saldos, inversiones y actividad: la pantalla no habilita envío, swap ni postings de journal. Los retiros a tu cuenta bancaria se solicitan en la sección Retiros y los paga y confirma un operador de CTG One con referencia bancaria; ninguna otra capacidad de movimiento está habilitada.
          </p>
        </Container>
      </main>
    </div>
  );
}

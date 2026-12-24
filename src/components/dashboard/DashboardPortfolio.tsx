'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useOwnerScopedRead } from '@/hooks/useOwnerScopedRead';
import { PisaoLoansOverview } from './PisaoLoansOverview';
import { PisaoPortfolioPanel } from './PisaoPortfolioPanel';
import { SharePortfolioPanel } from './SharePortfolioPanel';
import { PortfolioTracking } from './PortfolioTracking';
import { ArrowRight, BarChart3, RefreshCw, Search } from 'lucide-react';
import { parsePortfolioSnapshot, normalizePortfolioSearch } from '@/lib/account/portfolio';
import { formatCents } from '@/lib/format';
import { AnimatedAmount } from './AnimatedAmount';
import { EmptyState } from './AreaIllustrations';
import { TapButton } from './TapButton';
import visual from './AreaVisual.module.css';

export function DashboardPortfolio({ ownerId }: { ownerId: string }) {
  const { userId, isLoading } = useAuth();
  const owner = !isLoading && userId === ownerId ? ownerId : null;
  const { state, refresh } = useOwnerScopedRead(owner, '/api/dashboard/portfolio', parsePortfolioSnapshot);
  const snapshot = state.data;
  const error = state.status === 'error';
  const [query, setQuery] = useState('');
  const [activeLot, setActiveLot] = useState<string | null>(null);
  const [sort, setSort] = useState<'capital' | 'code'>('capital');

  const term = normalizePortfolioSearch(query);
  return <section data-area="portfolio" className={visual.area} aria-labelledby="portfolio-title">
    <div className={`${visual.rise} ${visual.card} ${visual.hero} p-5 sm:p-8`}>
      <p className={`${visual.tint} text-xs font-semibold uppercase tracking-widest`}>Inversiones</p>
      <h1 id="portfolio-title" className="mt-2 flex items-center gap-3 font-outfit text-3xl font-semibold sm:text-4xl"><BarChart3 className={visual.tint} aria-hidden="true" /> Mi portafolio</h1>
      <p className="mt-2 text-sm text-white/70">Consulta el capital asignado a tus negocios y lotes registrados.</p>
    </div>
    <div className={`${visual.rise} mt-5 flex flex-wrap items-center justify-between gap-3`}>
      <p className="text-xs text-white/60">{snapshot ? 'Consulta: ' + new Date(snapshot.asOf).toLocaleString('es-CO', { timeZone: 'America/Bogota' }) : 'Estado del portafolio'}</p>
      <TapButton onClick={refresh} disabled={!snapshot && !error}
        className={`${visual.tint} inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 px-4 text-sm font-semibold disabled:opacity-50`}><RefreshCw size={16} aria-hidden="true" /> Actualizar</TapButton>
    </div>
    {owner && <PisaoLoansOverview />}
    <PisaoPortfolioPanel owner={owner} />
    <SharePortfolioPanel owner={owner} />
    {snapshot && <PortfolioTracking snapshot={snapshot} />}
    {error ? <p role="alert" className="rounded-xl border border-amber-400/30 p-4 text-sm text-amber-200">No fue posible confirmar el portafolio. Usa Actualizar para reintentar.</p>
      : !snapshot ? <p role="status" className="text-sm text-white/65">Consultando participaciones…</p>
      : snapshot.businesses.length === 0 ? <div className={`${visual.card} p-5`}>
        <EmptyState kind="portfolio" title="No hay asignaciones de capital registradas en esta fuente.">
          <Link href="/dashboard/invertir" prefetch={false} className={`${visual.tint} ${visual.tap} mt-1 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 px-4`}>Explorar oportunidades <ArrowRight size={16} /></Link>
        </EmptyState>
      </div> : <>
        <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_200px]">
          <label className="text-sm text-white/70">Buscar lote
            <span className="mt-1 flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-[#101315] px-3 focus-within:border-[rgb(167,139,250)]">
              <Search size={16} aria-hidden="true" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Código o estilo" className="min-w-0 flex-1 bg-transparent py-2 outline-none" />
            </span>
          </label>
          <label className="text-sm text-white/70">Ordenar por
            <select value={sort} onChange={e => setSort(e.target.value as 'capital' | 'code')} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#101315] px-3 text-white">
              <option value="capital">Mayor capital</option><option value="code">Código de lote</option>
            </select>
          </label>
        </div>
        {snapshot.businesses.map(business => {
          const lots = business.lots.filter(lot => !term || normalizePortfolioSearch(business.name + ' ' + lot.code + ' ' + lot.style).includes(term))
            .sort((a, b) => sort === 'capital' ? b.capitalCents - a.capitalCents : a.code.localeCompare(b.code));
          return <article key={business.key} className={`${visual.rise} ${visual.card} p-5`}>
            <h2 className="font-outfit text-xl font-semibold">{business.name}</h2>
            <p className="mt-1 text-sm text-white/65">{business.lots.length} lotes · {business.allocations} asignaciones</p>
            <p className="mt-3 text-xs text-white/60">Capital asignado</p>
            <p className={`${visual.tint} ${visual.amount} font-outfit text-2xl font-semibold`}><AnimatedAmount cents={business.capitalCents} /></p>
            <ul className="mt-4 space-y-1">
              {lots.map(lot => {
                const share = business.capitalCents > 0 ? Math.min(100, Math.round((lot.capitalCents * 100) / business.capitalCents)) : 0;
                return <li key={lot.id} data-active={activeLot === lot.id} tabIndex={0} className={`${visual.row} px-3 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[rgb(167,139,250)]`}
                  onMouseEnter={() => setActiveLot(lot.id)} onMouseLeave={() => setActiveLot(null)} onFocus={() => setActiveLot(lot.id)} onBlur={() => setActiveLot(null)}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><p className="text-sm font-semibold">{lot.code}</p><p className="text-xs text-white/65">{lot.style} · {lot.allocations} asignaciones</p></div>
                    <span className="text-sm font-semibold">{formatCents(lot.capitalCents)} <span className="text-xs font-normal text-white/55">· {share}%</span></span>
                  </div>
                  <div className={`${visual.track} mt-2`} role="img" aria-label={`${share}% del capital asignado`}><div className={visual.fill} style={{ width: `${share}%` }} /></div>
                </li>;
              })}
            </ul>
            {!lots.length && <EmptyState kind="activity" title="No hay lotes que coincidan con la búsqueda." />}
            <Link href="/inversion/app" prefetch={false} className={`${visual.tint} ${visual.tap} mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-1 text-sm`}>Ver seguimiento de inversión <ArrowRight size={16} /></Link>
          </article>;
        })}
      </>}
    <p className="mt-4 text-xs leading-5 text-white/55">El capital corresponde a asignaciones registradas. Los saldos de Wallet y los registros de liquidación se mantienen separados. Las inversiones PISÁO se consultan por separado de las participaciones por lotes.</p>
  </section>;
}

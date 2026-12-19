'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, BarChart3, RefreshCw, Search } from 'lucide-react';
import { isPortfolioSnapshot, type PortfolioSnapshot } from '@/lib/account/portfolio';
import { formatCents } from '@/lib/format';

export function DashboardPortfolio({ ownerId }: { ownerId: string }) {
  const [snapshot, setSnapshot] = useState<PortfolioSnapshot | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'capital' | 'code'>('capital');
  useEffect(() => {
    const controller = new AbortController();
    setSnapshot(null);
    setError(false);
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/portfolio', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        const data: unknown = await response.json();
        if (!response.ok || !isPortfolioSnapshot(data, ownerId)) throw new Error('Invalid portfolio');
        if (!controller.signal.aborted) setSnapshot(data);
      } catch { if (!controller.signal.aborted) setError(true); }
    })();
    return () => controller.abort();
  }, [ownerId, attempt]);

  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const term = normalize(query);
  return <section aria-labelledby="portfolio-title">
    <div className="rounded-2xl border border-[#e3b653]/20 bg-gradient-to-br from-[#182126] to-[#101315] p-5 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-widest text-[#e3b653]">Inversiones</p>
      <h1 id="portfolio-title" className="mt-2 flex items-center gap-3 font-outfit text-3xl font-semibold sm:text-4xl"><BarChart3 className="text-[#e3b653]" aria-hidden="true" /> Mi portafolio</h1>
      <p className="mt-2 text-sm text-white/70">Consulta el capital asignado a tus negocios y lotes registrados.</p>
    </div>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-white/60">{snapshot ? 'Consulta: ' + new Date(snapshot.asOf).toLocaleString('es-CO', { timeZone: 'America/Bogota' }) : 'Estado del portafolio'}</p>
      <button type="button" onClick={() => setAttempt(n => n + 1)} disabled={!snapshot && !error}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653] disabled:opacity-50"><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
    </div>
    {error ? <p role="alert" className="rounded-xl border border-amber-400/30 p-4 text-sm text-amber-200">No fue posible confirmar el portafolio. Usa Actualizar para reintentar.</p>
      : !snapshot ? <p role="status" className="text-sm text-white/65">Consultando participaciones…</p>
      : snapshot.businesses.length === 0 ? <div className="rounded-2xl border border-white/10 bg-[#101315] p-5">
        <p className="text-white/70">No hay asignaciones de capital registradas en esta fuente.</p>
        <Link href="/dashboard/invertir" prefetch={false} className="mt-3 inline-flex min-h-11 items-center gap-2 text-[#e3b653]">Explorar oportunidades <ArrowRight size={16} /></Link>
      </div> : <>
        <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_200px]">
          <label className="text-sm text-white/70">Buscar lote
            <span className="mt-1 flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-[#101315] px-3 focus-within:border-[#e3b653]">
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
          const lots = business.lots.filter(lot => !term || normalize(business.name + ' ' + lot.code + ' ' + lot.style).includes(term))
            .sort((a, b) => sort === 'capital' ? b.capitalCents - a.capitalCents : a.code.localeCompare(b.code));
          return <article key={business.key} className="rounded-2xl border border-white/10 bg-[#101315] p-5">
            <h2 className="font-outfit text-xl font-semibold">{business.name}</h2>
            <p className="mt-1 text-sm text-white/65">{business.lots.length} lotes · {business.allocations} asignaciones</p>
            <p className="mt-3 text-xs text-white/60">Capital asignado</p>
            <p className="font-outfit text-2xl font-semibold text-[#e3b653]">{formatCents(business.capitalCents)}</p>
            <ul className="mt-4 divide-y divide-white/10">
              {lots.map(lot => <li key={lot.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div><p className="text-sm font-semibold">{lot.code}</p><p className="text-xs text-white/65">{lot.style} · {lot.allocations} asignaciones</p></div>
                <span className="text-sm font-semibold">{formatCents(lot.capitalCents)}</span>
              </li>)}
            </ul>
            {!lots.length && <p className="mt-3 text-sm text-white/65">No hay lotes que coincidan con la búsqueda.</p>}
            <Link href="/inversion/app" prefetch={false} className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]">Ver seguimiento de inversión <ArrowRight size={16} /></Link>
          </article>;
        })}
      </>}
    <p className="mt-4 text-xs leading-5 text-white/55">El capital corresponde a asignaciones registradas. Los saldos de Wallet y los resultados de liquidación se consultan por separado. Otros negocios aparecerán cuando dispongan de una fuente de asignaciones integrada.</p>
  </section>;
}

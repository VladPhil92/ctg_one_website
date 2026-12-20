'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Landmark, RefreshCw, Search, WalletCards } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useOwnerScopedRead } from '@/hooks/useOwnerScopedRead';
import { filterFinancialHistory, parseFinancialHistory, type DashboardFinancialActivity } from '@/lib/account/financial-snapshot';
import { formatCents } from '@/lib/format';

const categories = [{ value: 'all', label: 'Todo' }, { value: 'wallet', label: 'Mi dinero' }, { value: 'investment', label: 'Inversiones' }] as const;
const directions = { credit: 'Abono', debit: 'Cargo', neutral: 'Participación registrada' } as const;

export function CanonicalFinancialHistory({ userId }: { userId: string }) {
  const { userId: activeUserId, isLoading } = useAuth();
  const owner = !isLoading && activeUserId === userId ? userId : null;
  const { state, refresh } = useOwnerScopedRead(owner, '/api/dashboard/activity', parseFinancialHistory);
  const [category, setCategory] = useState<'all' | 'wallet' | 'investment'>('all');
  const [direction, setDirection] = useState<'all' | DashboardFinancialActivity['direction']>('all');
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(20);
  const items = state.data ? filterFinancialHistory(state.data.items, category, direction, query) : [];
  const filtered = category !== 'all' || direction !== 'all' || query.trim() !== '';
  return <section aria-labelledby="canonical-history-title">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 id="canonical-history-title" className="font-outfit text-3xl font-semibold">Historial financiero</h1>
      <button type="button" onClick={refresh} disabled={state.status === 'loading'} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653] disabled:opacity-50"><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
    </div>
    <p className="mb-4 text-sm text-white/65">Movimientos confirmados de Wallet y registros de inversión. Los saldos son independientes; una participación no es un cargo de Wallet.</p>
    <div className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold text-[#e3b653]">
      <Link href="/dashboard/depositos" className="inline-flex min-h-11 items-center gap-2">Ver estado de recargas <ArrowRight size={14} aria-hidden="true" /></Link>
      <Link href="/dashboard/invertir/solicitudes" className="inline-flex min-h-11 items-center gap-2">Solicitudes de inversión <ArrowRight size={14} aria-hidden="true" /></Link>
    </div>
    <div role="group" aria-label="Filtrar actividad" className="mb-3 flex flex-wrap gap-2">
      {categories.map(({ value, label }) => <button key={value} type="button" aria-pressed={category === value} onClick={() => { setCategory(value); setVisible(20); }}
        className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${category === value ? 'border-[#e3b653] bg-[#e3b653]/10 text-[#e3b653]' : 'border-white/15 text-white/75'}`}>{label}</button>)}
    </div>
    <div className="mb-4 grid gap-3 sm:grid-cols-2">
      <label className="text-sm text-white/75">Buscar en la actividad
        <span className="mt-1 flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-[#101315] px-3">
          <Search size={17} aria-hidden="true" /><input value={query} onChange={event => { setQuery(event.target.value); setVisible(20); }} placeholder="Nombre o moneda" className="min-w-0 flex-1 bg-transparent py-2 text-white" />
        </span>
      </label>
      <label className="text-sm text-white/75">Tipo de movimiento
        <select value={direction} onChange={event => { setDirection(event.target.value as typeof direction); setVisible(20); }} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#101315] px-3 text-white">
          <option value="all">Todos los tipos</option>
          {Object.entries(directions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {filtered && <button type="button" onClick={() => { setQuery(''); setDirection('all'); setCategory('all'); setVisible(20); }} className="min-h-11 justify-self-start text-sm font-semibold text-[#e3b653] underline">Limpiar filtros</button>}
    </div>
    <div className="rounded-2xl border border-white/10 bg-[#101315] p-4 sm:p-5" aria-busy={state.status === 'loading'}>
      {state.status === 'loading' ? <p role="status" className="text-sm text-white/65">Cargando actividad…</p>
        : state.data === null ? <p role="alert" className="text-sm text-amber-200">No fue posible confirmar el historial. Usa Actualizar para reintentar.</p>
        : <>
          <p className="mb-3 text-xs text-white/65" aria-live="polite">{items.length} de {state.data.items.length} registros consultados. {state.data.hasMore ? 'Hay movimientos anteriores fuera de esta vista; se muestran los 100 más recientes.' : 'Últimos movimientos confirmados.'}</p>
          {items.length === 0 ? <p className="text-sm text-white/65">{filtered ? 'No hay coincidencias entre los registros consultados.' : 'No hay actividad registrada para esta vista.'}</p>
            : <ul className="divide-y divide-white/10">{items.slice(0, visible).map(item => {
              const Icon = item.category === 'wallet' ? WalletCards : Landmark;
              return <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e3b653]/10 text-[#e3b653]"><Icon size={19} aria-hidden="true" /></span>
                <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{item.title}</p>
                  <p className="mt-1 text-xs text-white/65">{item.category === 'wallet' ? 'Mi dinero' : 'Inversiones'} · {directions[item.direction]} · {new Date(item.date).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</p>
                </div>
                <span className="text-right text-sm font-semibold">{item.direction === 'credit' ? '+ ' : item.direction === 'debit' ? '− ' : ''}{formatCents(item.amountCents, item.currency)} <span className="text-xs text-white/65">{item.currency}</span></span>
              </li>;
            })}</ul>}
          {items.length > visible && <button type="button" onClick={() => setVisible(value => value + 20)} className="mt-4 min-h-11 rounded-xl border border-white/15 px-5 text-sm text-[#e3b653]">Cargar más actividad</button>}
        </>}
    </div>
    {state.data && <p className="mt-3 text-xs text-white/55">Consulta: {new Date(state.data.asOf).toLocaleString('es-CO', { timeZone: 'America/Bogota' })} · Los filtros se aplican a un máximo de 100 registros recientes, no a todo el historial.</p>}
  </section>;
}

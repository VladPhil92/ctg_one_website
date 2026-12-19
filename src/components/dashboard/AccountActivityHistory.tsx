'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, CircleAlert, Landmark, Search, WalletCards } from 'lucide-react';
import { useInvestorHistory } from '@/hooks/useInvestorHistory';
import { useAccountTransactions } from '@/hooks/useAccountTransactions';
import { useWallet } from '@/hooks/useWallet';
import { buildAccountActivity, filterAccountActivity, searchAccountActivity, type ActivityStatusFilter, type ActivityFilter } from '@/lib/account/activity';
import { formatCents } from '@/lib/format';
import type { AccountReadState } from '@/hooks/useWallet';
import type { Transaction } from '@/types/domain';

const statusLabels = {
  pending: 'Pendiente', approved: 'Aprobado', rejected: 'Rechazado', recorded: 'Registrado',
};
const filters: { value: ActivityFilter; label: string }[] = [
  { value: 'all', label: 'Todo' },
  { value: 'wallet', label: 'Mi dinero' },
  { value: 'investment', label: 'Inversiones' },
];

export function AccountActivityHistory({ transactions, transactionState, refreshTransactions, currency, full = false, limit = 5, onLoadMore }: {
  transactions: Transaction[];
  transactionState: AccountReadState;
  refreshTransactions: () => unknown;
  currency: string;
  full?: boolean;
  limit?: number;
  onLoadMore?: () => void;
}) {
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [statusFilter, setStatusFilter] = useState<ActivityStatusFilter>('all');
  const [query, setQuery] = useState('');
  const history = useInvestorHistory(limit);
  const categoryItems = filterAccountActivity(buildAccountActivity({
    transactions: transactionState === 'ready' ? transactions : [],
    payments: history.paymentError ? [] : history.payments,
    investments: history.investmentError ? [] : history.investments,
    walletCurrency: currency,
  }), filter);
  const items = full ? searchAccountActivity(categoryItems, query, statusFilter) : categoryItems;
  const hasSearch = full && (query.trim() !== '' || statusFilter !== 'all' || filter !== 'all');
  const loading = transactionState === 'loading' || history.loading;
  const failed = transactionState === 'error' || history.paymentError || history.investmentError;

  return <section aria-labelledby="account-activity-title">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 id="account-activity-title" className="font-outfit text-2xl font-semibold">Actividad reciente</h2>
      {!full && <Link href="/dashboard/historial" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]">Ver historial <ArrowRight size={16} /></Link>}
    </div>
    {full && <div role="group" aria-label="Filtrar actividad" className="mb-4 flex flex-wrap gap-2">
      {filters.map(({ value, label }) => <button key={value} type="button" aria-pressed={filter === value}
        onClick={() => setFilter(value)}
        className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${filter === value ? 'border-[#e3b653] bg-[#e3b653]/10 text-[#e3b653]' : 'border-white/15 text-white/75'}`}>{label}</button>)}
    </div>}
    {full && <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(150px,220px)]">
      <label className="text-sm text-white/75">
        Buscar en la actividad
        <span className="mt-1 flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-[#101315] px-3">
          <Search size={17} aria-hidden="true" />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nombre, detalle o moneda"
            className="min-w-0 flex-1 bg-transparent py-2 text-white outline-none" />
        </span>
      </label>
      <label className="text-sm text-white/75">Estado
        <select value={statusFilter} onChange={event => setStatusFilter(event.target.value as ActivityStatusFilter)}
          className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#101315] px-3 text-white">
          <option value="all">Todos los estados</option>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <p className="text-xs text-white/60 sm:col-span-2">Los filtros se aplican a los movimientos cargados. Usa «Cargar más actividad» para ampliar la búsqueda.</p>
      {hasSearch && <button type="button" onClick={() => { setQuery(''); setStatusFilter('all'); setFilter('all'); }}
        className="min-h-11 justify-self-start text-sm font-semibold text-[#e3b653] underline">Limpiar filtros</button>}
    </div>}
    <div className="rounded-2xl border border-white/10 bg-[#101315] p-4 sm:p-5" aria-busy={loading}>
      {loading && <p role="status" className="text-sm text-white/65">Cargando actividad…</p>}
      {failed && <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 text-sm text-amber-200">
        <CircleAlert size={17} aria-hidden="true" /> Parte de la actividad no está disponible.
        <button type="button" className="min-h-11 font-semibold underline" onClick={() => { void refreshTransactions(); history.refresh(); }}>Reintentar</button>
      </div>}
      {!loading && !failed && items.length === 0 && <p className="text-sm text-white/65">{hasSearch ? 'No hay coincidencias entre los movimientos cargados.' : 'No hay actividad registrada para esta vista.'}</p>}
      {items.length > 0 && <ul className="divide-y divide-white/10">
        {(full ? items : items.slice(0, 5)).map(item => {
          const Icon = item.category === 'wallet' ? WalletCards : Landmark;
          return <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e3b653]/10 text-[#e3b653]"><Icon size={19} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold">{item.title}</p>
              <p className="mt-1 text-xs text-white/65">{item.category === 'wallet' ? 'Mi dinero' : 'Inversiones'} · {statusLabels[item.status]} · {new Date(item.date).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</p>
            </div>
            <span className="text-right text-sm font-semibold">{formatCents(item.amount, item.currency)}</span>
          </li>;
        })}
      </ul>}
    </div>
    {full && onLoadMore && !loading && (history.hasMore || transactions.length >= limit) &&
      <button type="button" onClick={onLoadMore} className="mt-4 min-h-11 rounded-xl border border-white/15 px-5 text-sm text-[#e3b653]">Cargar más actividad</button>}
    <p className="mt-3 text-xs text-white/55">Los movimientos de la cuenta y las participaciones pertenecen a saldos independientes.</p>
  </section>;
}

export function FullAccountActivityHistory() {
  const [limit, setLimit] = useState(20);
  const { transactions, state, refresh } = useAccountTransactions(limit);
  const { wallet } = useWallet();
  return <AccountActivityHistory transactions={transactions} transactionState={state} refreshTransactions={refresh}
    currency={wallet?.currency ?? 'COP'} full limit={limit} onLoadMore={() => setLimit(value => value + 20)} />;
}

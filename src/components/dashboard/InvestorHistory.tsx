'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ArrowRight } from 'lucide-react';
import { useInvestorHistory, type InvestorHistoryItem } from '@/hooks/useInvestorHistory';
import { formatCents } from '@/lib/format';

function HistoryList({ title, items, error, loading, payment }: {
  title: string; items: InvestorHistoryItem[]; error: boolean; loading: boolean; payment?: boolean;
}) {
  const Icon = payment ? ArrowDownLeft : ArrowUpRight;
  return <div className="min-w-0 rounded-2xl border border-white/10 bg-[#101315] p-5">
    <h3 className="font-outfit text-lg font-semibold">{title}</h3>
    {loading ? <p className="mt-4 text-sm text-white/60">Cargando historial…</p>
      : error ? <p className="mt-4 text-sm text-amber-200">No fue posible cargar este historial.</p>
      : items.length === 0 ? <p className="mt-4 text-sm text-white/60">Aún no hay {payment ? 'pagos recibidos' : 'inversiones realizadas'}.</p>
      : <ul className="mt-3 divide-y divide-white/10">{items.map(item => <li key={item.id} className="flex items-start gap-3 py-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#e3b653]/10 text-[#e3b653]"><Icon size={17} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold">{item.title}</p>
          <p className="mt-1 text-xs text-white/60">{item.detail} · {new Date(item.date).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</p>
        </div>
        <span className="text-right text-sm font-semibold">{formatCents(item.amount, 'COP')}</span>
      </li>)}</ul>}
  </div>;
}

export function InvestorHistory({ full = false }: { full?: boolean }) {
  const [limit, setLimit] = useState(full ? 20 : 3);
  const history = useInvestorHistory(limit);
  return <section id="actividad" aria-labelledby="history-title">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 id="history-title" className="font-outfit text-2xl font-semibold">Historial</h2>
      {!full && <Link href="/dashboard/historial" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]">Ver historial <ArrowRight size={16} /></Link>}
    </div>
    <div className="grid gap-3 xl:grid-cols-2">
      <HistoryList title="Pagos recibidos" items={history.payments} error={history.paymentError} loading={history.loading} payment />
      <HistoryList title="Inversiones realizadas" items={history.investments} error={history.investmentError} loading={history.loading} />
    </div>
    {(history.paymentError || history.investmentError) && !history.loading &&
      <button type="button" onClick={history.refresh} className="mt-3 min-h-11 text-sm text-[#e3b653]">Reintentar historial</button>}
    {full && history.hasMore && !history.loading && <button type="button" onClick={() => setLimit(value => value + 20)}
      className="mt-4 min-h-11 rounded-xl border border-white/15 px-5 text-sm text-[#e3b653]">Cargar más</button>}
  </section>;
}

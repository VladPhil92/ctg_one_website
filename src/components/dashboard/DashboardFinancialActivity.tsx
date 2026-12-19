'use client';

import Link from 'next/link';
import { ArrowRight, Landmark, WalletCards } from 'lucide-react';
import type { DashboardFinancialSnapshot } from '@/lib/account/financial-snapshot';
import { formatCents } from '@/lib/format';

export function DashboardFinancialActivity({ activity, loading, retry }: {
  activity: DashboardFinancialSnapshot['activity'] | undefined;
  loading: boolean;
  retry: () => void;
}) {
  return <section aria-labelledby="financial-activity-title">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 id="financial-activity-title" className="font-outfit text-2xl font-semibold">Actividad reciente</h2>
      <Link href="/dashboard/historial" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]">Ver historial <ArrowRight size={16} /></Link>
    </div>
    <div data-dash-surface className="rounded-2xl border border-white/10 bg-[#101315] p-4 sm:p-5">
      {loading ? <p role="status" className="text-sm text-white/65">Cargando actividad…</p>
        : !activity || activity.state === 'error' ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-amber-200">
          No fue posible confirmar la actividad.
          <button type="button" onClick={retry} className="min-h-11 font-semibold underline">Reintentar</button>
        </div> : activity.data.length === 0 ? <p className="text-sm text-white/65">No hay actividad registrada para esta vista.</p>
        : <ul className="divide-y divide-white/10">{activity.data.map(item => {
          const Icon = item.category === 'wallet' ? WalletCards : Landmark;
          return <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e3b653]/10 text-[#e3b653]"><Icon size={19} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold">{item.title}</p>
              <p className="mt-1 text-xs text-white/65">{item.category === 'wallet' ? 'Mi dinero' : 'Inversiones'} · {new Date(item.date).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</p>
            </div>
            <span className="text-right text-sm font-semibold">{item.direction === 'debit' ? '− ' : item.direction === 'credit' ? '+ ' : ''}{formatCents(item.amountCents, item.currency)}</span>
          </li>;
        })}</ul>}
    </div>
    <p className="mt-3 text-xs text-white/55">Se muestran movimientos confirmados y participaciones registradas. Cada saldo conserva su propia fuente.</p>
  </section>;
}

'use client';

import Link from 'next/link';
import { useOwnerScopedRead } from '@/hooks/useOwnerScopedRead';
import { parsePisaoPortfolio } from '@/lib/account/financial-snapshot';
import { formatCents } from '@/lib/format';
import { buildInvestmentGrowth } from '@/lib/account/investment-growth';
import { InvestmentGrowthCard } from './InvestmentGrowthCard';

const money = (value: number) => formatCents(value, 'COP');
export function PisaoPortfolioPanel({ owner }: { owner: string | null }) {
  const { state, refresh } = useOwnerScopedRead(owner, '/api/dashboard/private-financing', parsePisaoPortfolio);
  const data = state.data;
  const growth = data ? buildInvestmentGrowth({ lotsCommittedCents: 0, mutuoInvestedCents: data.investedCents, interestPaidCents: data.interestPaidCents, interestRemainingCents: data.interestRemainingCents, interestTimeline: data.interestTimeline }) : null;
  return <section aria-labelledby="pisao-portfolio-title" className="my-5 rounded-2xl border border-[#e3b653]/25 bg-[#101315] p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="pisao-portfolio-title" className="font-outfit text-xl font-semibold">Financiamiento privado · PISÁO</h2>
      <button type="button" onClick={refresh} disabled={state.status === 'loading'} className="min-h-11 text-sm font-semibold text-[#e3b653] disabled:opacity-50">Actualizar mutuos</button>
    </div>
    {state.status === 'loading' ? <p role="status" className="text-sm text-white/65">Consultando mutuos confirmados…</p> :
      !data ? <p role="alert" className="text-sm text-amber-200">No fue posible confirmar los datos de financiamiento. Reintenta.</p> :
      data.positions.length === 0 ? <p className="text-sm text-white/65">Aún no tienes mutuos confirmados. Las solicitudes pendientes no se suman a tu capital invertido.</p> :
      <>
        {growth && <div className="mt-4 rounded-xl border border-[#e3b653]/20 bg-black/20 p-4"><InvestmentGrowthCard growth={growth} headingLevel="h3" /><p className="mt-3 text-xs text-white/55">Aquí solo se cuentan tus mutuos PISÁO; los lotes están más abajo.</p></div>}
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Capital invertido en mutuos', data.investedCents],
            ['Capital pendiente de devolución', data.outstandingCents],
            ['Capital devuelto', data.principalReturnedCents],
            ['Intereses registrados como pagados', data.interestPaidCents],
            ['Intereses pendientes según calendario', data.interestRemainingCents],
          ].map(([label, value]) => <div key={label} className="rounded-xl border border-white/10 bg-black/20 p-3">
            <dt className="text-xs text-white/65">{label}</dt><dd className="mt-1 break-words text-lg font-semibold text-[#e3b653]">{money(Number(value))}</dd>
          </div>)}
        </dl>
        <ul className="mt-5 space-y-3">{data.positions.map(p => <li key={p.id} className="rounded-xl border border-white/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{p.reference}</strong><span className="rounded-full bg-white/10 px-3 py-1 text-xs">{p.status === 'ACTIVE' ? 'Activo' : 'Completado'}</span></div>
          <p className="mt-2 text-sm text-white/75">{money(p.investedCents)} · {p.term} meses · Capital pendiente: {money(p.outstandingCents)}</p>
          <p className="mt-2 text-xs text-white/65">Cuotas pagadas: {p.paidCount} de {p.term}</p>
          <progress className="mt-1 h-2 w-full accent-[#e3b653]" value={p.paidCount} max={p.term} aria-label="Cuotas pagadas" />
          {p.nextDue && <p className="mt-2 text-sm text-white/75">Próxima cuota programada: {p.nextDue.date} · Interés {money(p.nextDue.interestCents)} · Capital {money(p.nextDue.principalCents)}</p>}
        </li>)}</ul>
      </>}
    <p className="mt-3 text-xs text-white/55">Los pagos son registros confirmados por el administrador. Las proyecciones no son saldo disponible en Wallet.</p>
    <Link href="/dashboard/invertir/financiamiento" prefetch={false} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#e3b653]">Ver solicitudes, contrato y calendario</Link>
  </section>;
}

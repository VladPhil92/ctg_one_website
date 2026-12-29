'use client';

import Link from 'next/link';
import { useOwnerScopedRead } from '@/hooks/useOwnerScopedRead';
import { formatSharePercent } from '@/lib/investment/share-offerings';
import { offeringLabel } from '@/lib/transparency/model';
import { parseSharePortfolio, SHARE_PURCHASE_STATUS_LABEL } from '@/lib/investment/share-purchases';

const cop = (n: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);
const nameOf = offeringLabel;

export function SharePortfolioPanel({ owner }: { owner: string | null }) {
  const { state, refresh } = useOwnerScopedRead(owner, '/api/dashboard/share-purchases', parseSharePortfolio);
  const data = state.data;
  // Sin compras ni reservas el panel no ocupa espacio mientras la modalidad esté apagada.
  if (data && data.holdings.length === 0 && data.pending.length === 0) return null;
  return <section aria-labelledby="share-portfolio-title" className="my-5 rounded-2xl border border-[#e3b653]/25 bg-[#101315] p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="share-portfolio-title" className="font-outfit text-xl font-semibold">Mis participaciones</h2>
      <button type="button" onClick={refresh} disabled={state.status === 'loading'} className="min-h-11 text-sm font-semibold text-[#e3b653] disabled:opacity-50">Actualizar</button>
    </div>
    {state.status === 'loading' ? <p role="status" className="text-sm text-white/65">Consultando tus participaciones en utilidades…</p> :
      !data ? <p role="alert" className="text-sm text-amber-200">No fue posible confirmar tus participaciones en utilidades. Reintenta.</p> : <>
        {data.holdings.length > 0 && <>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-black/20 p-3"><dt className="text-xs text-white/65">Participación confirmada (suma)</dt><dd className="mt-1 text-lg font-semibold text-[#e3b653]">{formatSharePercent(data.totalTenths)} %</dd></div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-3"><dt className="text-xs text-white/65">Pagado y confirmado</dt><dd className="mt-1 text-lg font-semibold text-[#e3b653]">{cop(data.totalCop)}</dd></div>
          </dl>
          <ul className="mt-4 space-y-2">{data.holdings.map(h => <li key={h.offeringId} className="rounded-xl border border-white/10 p-3 text-sm">
            <strong>{nameOf(h.offeringId)}</strong> · {formatSharePercent(h.tenths)} % · {cop(h.amountCop)}</li>)}</ul>
        </>}
        {data.pending.length > 0 && <div className="mt-4"><h3 className="text-sm font-semibold">Reservas en curso (aún no son participación)</h3>
          <ul className="mt-2 space-y-2">{data.pending.map(p => <li key={p.id} className="rounded-xl border border-white/10 p-3 text-sm text-white/80">
            <strong>{nameOf(p.offeringId)}</strong> · {formatSharePercent(p.tenths)} % · {cop(p.amountCop)} · {SHARE_PURCHASE_STATUS_LABEL[p.status as keyof typeof SHARE_PURCHASE_STATUS_LABEL] ?? p.status} · {p.reference}</li>)}</ul></div>}
        <p className="mt-3 text-xs text-white/55">Solo cuentan las participaciones con pago confirmado por el administrador. Esta constancia operativa muestra tu participación en utilidades; no es una acción ni te hace socio.</p>
        <Link href="/dashboard/invertir/acciones" prefetch={false} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#e3b653]">Ver ofertas y reservas</Link>
      </>}
  </section>;
}

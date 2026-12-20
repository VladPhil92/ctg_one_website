'use client';

import { useState } from 'react';
import { formatFinancialReportCents } from '@/lib/account/financial-snapshot';
import { summarizePortfolioTracking, type PortfolioSnapshot } from '@/lib/account/portfolio';

const money = (cents: number) => formatFinancialReportCents(BigInt(cents)) + ' COP';

export function PortfolioTracking({ snapshot }: { snapshot: PortfolioSnapshot }) {
  const [selection, setSelection] = useState('all');
  const lots = snapshot.businesses.flatMap(b => b.lots);
  const groups = snapshot.tracking.state === 'ready' ? snapshot.tracking.groups : [];
  const unlinked = groups.find(group => group.lotId === null);
  const active = selection === 'all' || lots.some(l => l.id === selection) || (selection === 'unlinked' && unlinked) ? selection : 'all';
  const report = summarizePortfolioTracking(groups, active, snapshot.asOf);
  const monthRows = report.months.filter(m => m.capitalCents > 0 || m.settlementCents > 0);
  const max = Math.max(1, ...monthRows.flatMap(m => [m.capitalCents, m.settlementCents]));
  return <section aria-label="Seguimiento de inversiones" className="mb-5 rounded-2xl border border-white/10 bg-[#101315] p-4 sm:p-6">
    <h2 className="font-outfit text-xl font-semibold">Seguimiento de inversiones</h2>
    <p className="mt-2 text-sm text-white/65">Registros confirmados de CTG Craft Beer, no proyecciones. Una liquidación puede incluir devolución de capital; no equivale a rentabilidad ni a saldo disponible.</p>
    {snapshot.tracking.state === 'error' ? <p role="alert" className="mt-4 text-sm text-amber-200">No fue posible confirmar las liquidaciones y la evolución mensual. Las asignaciones verificadas siguen disponibles abajo.</p> : <>
      <label className="mt-4 block text-sm text-white/75">Inversión
        <select value={active} onChange={e => setSelection(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#080a0c] px-3 text-white sm:max-w-sm">
          <option value="all">Todos los registros</option>
          {lots.map(lot => <option key={lot.id} value={lot.id}>{lot.code} · {lot.style}</option>)}
          {unlinked && <option value="unlinked">Liquidaciones sin lote identificado</option>}
        </select>
      </label>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-white/10 p-4">
          <dt className="text-sm text-white/65">Capital asignado histórico</dt>
          <dd className="mt-1 break-words font-outfit text-2xl font-semibold text-[#e3b653] tabular-nums">{money(report.capitalCents)}</dd>
        </div>
        <div className="min-w-0 rounded-xl border border-white/10 p-4">
          <dt className="text-sm text-white/65">Liquidaciones positivas registradas</dt>
          <dd className="mt-1 break-words font-outfit text-2xl font-semibold text-emerald-300 tabular-nums">{money(report.settlementCents)}</dd>
          <dd className="mt-1 text-xs text-white/55">{report.settlementCount} {report.settlementCount === 1 ? 'registro' : 'registros'}</dd>
        </div>
      </dl>
      {active === 'all' && unlinked && <p className="mt-3 text-xs text-amber-200">Incluye {money(unlinked.settlementCents)} en liquidaciones que no se pueden vincular con certeza a un lote de tu portafolio.</p>}
      <h3 className="mt-5 font-outfit text-lg font-semibold">Evolución mensual · últimos 12 meses</h3>
      <p className="mt-1 text-xs text-white/60">Importes registrados en cada mes (hora de Colombia); no son acumulados ni valoraciones. Se omiten los meses sin movimientos.</p>
      {monthRows.length === 0 ? <p className="mt-4 text-sm text-white/65">No hay registros para esta evolución mensual.</p> :
        <ul aria-label="Evolución mensual de registros" className="mt-4 space-y-4">{monthRows.map(month => <li key={month.month} className="space-y-2">
          <p className="text-sm font-semibold">{month.month}</p>
          {[{ label: 'Capital asignado', value: month.capitalCents, color: 'bg-[#e3b653]' }, { label: 'Liquidaciones', value: month.settlementCents, color: 'bg-emerald-400' }].map(item =>
            <div key={item.label}>
              <div className="flex flex-wrap justify-between gap-x-2 text-xs text-white/75"><span>{item.label}</span><span className="tabular-nums break-words">{money(item.value)}</span></div>
              <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-white/10"><div className={`h-2 rounded-full ${item.color}`} style={{ width: `${item.value / max * 100}%` }} /></div>
            </div>)}
        </li>)}</ul>}
    </>}
  </section>;
}

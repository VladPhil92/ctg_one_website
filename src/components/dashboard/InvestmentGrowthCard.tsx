'use client';

import { formatBp, type GrowthPoint, type InvestmentGrowth } from '@/lib/account/investment-growth';
import { formatCents } from '@/lib/format';
import { AnimatedAmount } from './AnimatedAmount';

const money = (cents: number) => formatCents(cents, 'COP');
const day = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Step-line of the total after each registered interest payment; baseline = capital (axis starts at capital). */
function GrowthChart({ series }: { series: GrowthPoint[] }) {
  const W = 300, H = 84, PX = 8, PY = 10;
  const lo = series[0].totalCents, hi = series[series.length - 1].totalCents;
  const x = (i: number) => PX + (i * (W - 2 * PX)) / (series.length - 1);
  const y = (v: number) => H - PY - (hi === lo ? 0 : ((v - lo) * (H - 2 * PY)) / (hi - lo));
  const line = series.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.totalCents).toFixed(1)}`).join(' ');
  const area = `${line} L${x(series.length - 1).toFixed(1)} ${H - PY} L${x(0).toFixed(1)} ${H - PY} Z`;
  const last = series.length - 1;
  return <figure className="mt-4">
    <figcaption className="text-xs text-white/65">Tu total creciendo con cada interés pagado</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-auto w-full" role="img"
      aria-label={`Total en inversión: de ${money(lo)} (capital) a ${money(hi)} tras ${last} ${last === 1 ? 'día' : 'días'} con intereses pagados.`}>
      <defs><linearGradient id="growth-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6ee7b7" stopOpacity=".35" /><stop offset="1" stopColor="#6ee7b7" stopOpacity="0" /></linearGradient></defs>
      <line x1={PX} x2={W - PX} y1={H - PY} y2={H - PY} stroke="#e3b653" strokeOpacity=".55" strokeDasharray="3 4" />
      <path d={area} fill="url(#growth-fill)" />
      <path d={line} fill="none" stroke="#6ee7b7" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
      {series.slice(1).map((p, i) => <circle key={p.date} cx={x(i + 1)} cy={y(p.totalCents)} r={i + 1 === last ? 4 : 2.5} fill="#6ee7b7" stroke="#101315" strokeWidth="1.5" />)}
    </svg>
    <div className="flex justify-between text-[11px] text-white/55"><span>Capital {money(lo)}</span><span>{series[last].date ? day(series[last].date!) : ''} · {money(hi)}</span></div>
  </figure>;
}

/** Capital + ganancia = total: segmented bar, animated total, optional growth line and calendar progress. */
export function InvestmentGrowthCard({ growth, headingLevel: H = 'p' }: { growth: InvestmentGrowth; headingLevel?: 'p' | 'h3' }) {
  const hasGain = growth.gainCents > 0;
  const gainPct = hasGain ? Math.max(4, Math.min(96, (growth.gainCents * 100) / growth.totalCents)) : 0; // min 4% so the gain stays visible
  const bar = growth.collectedBp === null ? null : Math.min(100, growth.collectedBp / 100);
  return <div data-growth-card>
    <H className="text-xs font-semibold uppercase tracking-wider text-white/60">Total en inversión</H>
    <AnimatedAmount cents={growth.totalCents} className="mt-1 block break-words font-outfit text-3xl font-semibold sm:text-4xl" />
    {hasGain && growth.yieldBp !== null && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-3 py-1 text-sm font-semibold text-emerald-300">
      <span aria-hidden="true">▲</span> +{money(growth.gainCents)} · {formatBp(growth.yieldBp)} de rendimiento
    </p>}
    <div role="img" aria-label={`Del total, capital ${money(growth.capitalCents)} y ganancia ${money(growth.gainCents)}.`} className="mt-4 flex h-3 overflow-hidden rounded-full bg-white/10">
      <div className="h-full bg-[#e3b653]" style={{ width: `${100 - gainPct}%` }} />
      {hasGain && <div className="h-full bg-emerald-300" style={{ width: `${gainPct}%` }} />}
    </div>
    <dl className="mt-3 grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1.5 text-sm">
      <dt className="flex items-center gap-2 text-white/75"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#e3b653]" />Capital invertido</dt><dd className="text-right font-semibold">{money(growth.capitalCents)}</dd>
      <dt className="flex items-center gap-2 text-emerald-300/90"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-emerald-300" />Ganancia (intereses pagados)</dt><dd className="text-right font-semibold text-emerald-300">+{money(growth.gainCents)}</dd>
    </dl>
    {growth.series && <GrowthChart series={growth.series} />}
    {bar !== null && <div className="mt-4">
      <div className="flex justify-between gap-3 text-xs text-white/65">
        <span>Intereses cobrados del calendario</span><span className="font-semibold text-white/85">{formatBp(growth.collectedBp!)}</span>
      </div>
      <div role="progressbar" aria-label="Intereses cobrados del calendario" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(bar)}
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-[#e3b653] to-emerald-300" style={{ width: `${bar}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-white/60">Por cobrar según calendario: {money(growth.pendingInterestCents)} (aún no cuenta como ganancia).</p>
    </div>}
  </div>;
}

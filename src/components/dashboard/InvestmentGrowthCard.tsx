import { formatBp, type InvestmentGrowth } from '@/lib/account/investment-growth';
import { formatCents } from '@/lib/format';

const money = (cents: number) => formatCents(cents, 'COP');

/** Capital + ganancia = total, with a progress bar of scheduled interest already paid. */
export function InvestmentGrowthCard({ growth, headingLevel: H = 'p' }: { growth: InvestmentGrowth; headingLevel?: 'p' | 'h3' }) {
  const hasGain = growth.gainCents > 0;
  const bar = growth.collectedBp === null ? null : Math.min(100, growth.collectedBp / 100);
  return <div data-growth-card>
    <H className="text-xs font-semibold uppercase tracking-wider text-white/60">Total en inversión</H>
    <p className="mt-1 break-words font-outfit text-3xl font-semibold sm:text-4xl">{money(growth.totalCents)}</p>
    {hasGain && growth.yieldBp !== null && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-3 py-1 text-sm font-semibold text-emerald-300">
      <span aria-hidden="true">▲</span> +{money(growth.gainCents)} · {formatBp(growth.yieldBp)} de rendimiento
    </p>}
    <dl className="mt-4 grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1.5 text-sm">
      <dt className="text-white/70">Capital invertido</dt><dd className="text-right font-semibold">{money(growth.capitalCents)}</dd>
      <dt className="text-emerald-300/90">+ Ganancia (intereses pagados)</dt><dd className="text-right font-semibold text-emerald-300">{money(growth.gainCents)}</dd>
      <dt className="border-t border-white/15 pt-1.5 font-semibold">= Total</dt><dd className="border-t border-white/15 pt-1.5 text-right font-bold text-[#e3b653]">{money(growth.totalCents)}</dd>
    </dl>
    {bar !== null && <div className="mt-4">
      <div className="flex justify-between gap-3 text-xs text-white/65">
        <span>Intereses cobrados del calendario</span><span className="font-semibold text-white/85">{formatBp(growth.collectedBp!)}</span>
      </div>
      <div role="progressbar" aria-label="Intereses cobrados del calendario" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(bar)}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-[#e3b653] to-emerald-300" style={{ width: `${bar}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-white/60">Por cobrar según calendario: {money(growth.pendingInterestCents)} (aún no cuenta como ganancia).</p>
    </div>}
  </div>;
}

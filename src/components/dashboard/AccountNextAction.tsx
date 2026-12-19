'use client';

import Link from 'next/link';
import { ArrowRight, RefreshCw } from 'lucide-react';
import type { AccountActivationPlan } from '@/lib/account/activation';

export function AccountNextAction({ plan, onRetry, retrying, dataIncomplete }: {
  plan: AccountActivationPlan;
  onRetry: () => void;
  retrying: boolean;
  dataIncomplete: boolean;
}) {
  const action = plan.primary;
  return (
    <section data-dash-card data-dash-surface aria-labelledby="account-next-action" className="rounded-2xl border border-[#e3b653]/25 bg-[#101315] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#e3b653]">Tu siguiente mejor acción</p>
          <h2 id="account-next-action" className="mt-2 font-outfit text-xl font-semibold">{action.title}</h2>
          <p className="mt-2 text-sm leading-6 text-white/70">{action.description}</p>
        </div>
        {action.key === 'sync' ? (
          <button data-dash-primary type="button" onClick={onRetry} disabled={retrying}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#e3b653] px-4 font-semibold text-[#171207] disabled:opacity-60">
            <RefreshCw size={17} aria-hidden="true" /> {retrying ? 'Reintentando…' : 'Reintentar sincronización'}
          </button>
        ) : (
          <Link data-dash-primary href={action.href} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#e3b653] px-4 text-sm font-semibold text-[#171207]">
            {action.cta} <ArrowRight size={17} aria-hidden="true" />
          </Link>
        )}
      </div>
      {!dataIncomplete && <div className="mt-5 border-t border-white/10 pt-4">
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <span className="font-medium">Estado de tu cuenta</span>
          <span className="text-white/65">{plan.completedMilestones} de {plan.totalMilestones} hitos</span>
        </div>
        <div role="progressbar" aria-label="Hitos de activación de la cuenta" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={plan.progressPercent} className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
          <div data-dash-progress className="h-full rounded-full bg-[#e3b653]" style={{ width: `${plan.progressPercent}%` }} />
        </div>
        <p className="mt-2 text-xs text-white/55">Los hitos de uso son opcionales. Invertir no es un requisito para utilizar tu cuenta.</p>
      </div>}
    </section>
  );
}

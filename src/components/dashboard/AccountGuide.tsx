import Link from 'next/link';
import { ArrowRight, Check, CircleDashed, Clock3, HelpCircle } from 'lucide-react';
import type { AccountGuide as AccountGuideModel, AccountGuideStep } from '@/lib/account/account-guide';

const STATUS_LABEL: Record<AccountGuideStep['status'], string> = {
  done: 'Completado',
  current: 'Siguiente paso',
  upcoming: 'Pendiente',
  review: 'En revisión',
  unknown: 'Sin confirmar',
};

function StepIcon({ status }: { status: AccountGuideStep['status'] }) {
  const props = { size: 16, 'aria-hidden': true } as const;
  if (status === 'done') return <Check {...props} />;
  if (status === 'review') return <Clock3 {...props} />;
  if (status === 'unknown') return <HelpCircle {...props} />;
  return <CircleDashed {...props} />;
}

export function AccountGuide({ guide }: { guide: AccountGuideModel }) {
  return (
    <section data-dash-card data-dash-surface data-account-guide aria-labelledby="account-guide-title"
      className="rounded-2xl border border-white/10 bg-[#101315] p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#e3b653]">Guía de tu cuenta</p>
          <h2 id="account-guide-title" className="mt-2 font-outfit text-xl font-semibold">
            {guide.complete ? 'Tu cuenta está lista' : 'Activa tu cuenta paso a paso'}
          </h2>
        </div>
        <p className="text-sm text-white/65">
          {guide.requiredDone} de {guide.requiredTotal} pasos{guide.partial ? ' confirmados' : ''}
        </p>
      </div>
      <div role="progressbar" aria-label="Progreso de la guía de cuenta" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={guide.progressPercent} className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
        <div data-dash-progress className="h-full rounded-full bg-[#e3b653]" style={{ width: `${guide.progressPercent}%` }} />
      </div>
      {guide.partial && <p role="status" className="mt-2 text-xs text-amber-200">Algunos pasos no se pudieron confirmar; no los damos por pendientes ni por completados.</p>}
      <ol className="mt-4 grid gap-2">
        {guide.steps.map(step => (
          <li key={step.key} data-area={step.area} data-step-status={step.status}
            aria-current={step.status === 'current' ? 'step' : undefined}
            className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${step.status === 'current' ? 'border-[rgba(var(--area-rgb,227,182,83),.6)] bg-white/[.04]' : 'border-white/10'}`}>
            <span data-dash-icon className={`grid h-8 w-8 flex-none place-items-center rounded-full border ${step.status === 'done' ? 'border-transparent bg-[rgb(var(--area-rgb,227,182,83))] text-[#101315]' : 'border-white/20 text-white/70'}`}>
              <StepIcon status={step.status} />
            </span>
            <div className="min-w-0 flex-1 basis-48">
              <p className="text-sm font-medium">
                {step.title}
                {step.optional && <span className="ml-2 text-xs font-normal text-white/55">Opcional</span>}
                <span className="sr-only"> — {STATUS_LABEL[step.status]}</span>
              </p>
              <p className="mt-0.5 text-xs leading-5 text-white/65">{step.detail}</p>
            </div>
            {(step.status === 'current' || step.status === 'review' || step.status === 'upcoming') && (
              <Link data-dash-link href={step.href}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#e3b653]">
                {step.cta} <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

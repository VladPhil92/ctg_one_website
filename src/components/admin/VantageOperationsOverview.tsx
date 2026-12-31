'use client';

import { AlertTriangle, ChartNoAxesCombined, Mail, Timer } from 'lucide-react';
import { formatCop } from '@/lib/credit/vantage-credit';
import { VANTAGE_PENDING_LABELS, VANTAGE_PENDING_STAGES, type VantageOperationsSnapshot } from '@/lib/credit/vantage-monitoring';

const integer = (n: number) => n.toLocaleString('es-CO');
const decimal = (n: number | null, suffix: string) => n === null ? 'Sin datos' : n.toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' ' + suffix;
const age = (hours: number) => hours < 24 ? hours + ' h' : Math.floor(hours / 24) + ' d ' + (hours % 24) + ' h';

export function VantageOperationsOverview({ snapshot, disabled, onOpen }: {
  snapshot: VantageOperationsSnapshot | null;
  disabled: boolean;
  onOpen: (alert: VantageOperationsSnapshot['alerts'][number]) => void;
}) {
  if (!snapshot) return <section className="rounded-2xl border border-white/10 bg-[#111720] p-4">
    <h2 className="font-semibold">Control operativo</h2>
    <p className="mt-2 text-sm text-white/70">Indicadores no disponibles. Actualiza la bandeja para reintentar. Puedes seguir gestionando expedientes.</p>
  </section>;

  const metrics = [
    ['Solicitudes', snapshot.total],
    ['Estudios aprobados', snapshot.studyApproved],
    ['Radicadas', snapshot.filed],
    ['Aprobadas por Vantage', snapshot.providerApproved],
    ['No aprobadas por Vantage', snapshot.providerRejected],
    ['Desembolsos informados', snapshot.disbursed],
  ] as const;
  const maxStage = Math.max(1, ...VANTAGE_PENDING_STAGES.map(stage => snapshot.stages[stage]));
  return <section className="space-y-4 rounded-2xl border border-[#e3b653]/20 bg-[#111720] p-4 sm:p-5" aria-labelledby="vantage-operations-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="vantage-operations-title" className="flex items-center gap-2 text-lg font-semibold"><ChartNoAxesCombined size={20} className="text-[#f0c668]" aria-hidden="true" /> Control operativo de créditos</h2>
        <p className="mt-1 text-xs text-white/65">Expedientes dentro de la retención de un año · Independiente de los filtros.</p>
      </div>
      <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/65">{new Date(snapshot.asOf).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' })}</span>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {metrics.map(([label, count]) => <div key={label} className="min-w-0 rounded-xl border border-white/10 bg-black/20 p-3">
        <p className="text-xs leading-snug text-white/65">{label}</p>
        <strong className="mt-2 block text-xl tabular-nums text-[#f0c668]">{integer(count)}</strong>
      </div>)}
    </div>
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="rounded-xl border border-[#e3b653]/20 bg-[#e3b653]/[.05] p-4">
        <p className="text-xs text-white/65">Monto desembolsado informado</p>
        <strong className="mt-1 block break-words text-xl font-semibold text-[#f0c668]">{formatCop(snapshot.disbursedCop)}</strong>
        <p className="mt-1 text-xs text-white/60">Constancias vigentes; no es saldo CTG.</p>
      </div>
      <div className="rounded-xl border border-white/10 p-4">
        <p className="flex items-center gap-1.5 text-xs text-white/65"><Timer size={15} aria-hidden="true" /> Tiempo promedio de estudio</p>
        <strong className="mt-1 block text-xl font-semibold tabular-nums">{decimal(snapshot.averageStudyHours, 'h')}</strong>
        <p className="mt-1 text-xs text-white/60">{integer(snapshot.studySample)} estudios con resultado</p>
      </div>
      <div className="rounded-xl border border-white/10 p-4">
        <p className="flex items-center gap-1.5 text-xs text-white/65"><Timer size={15} aria-hidden="true" /> Respuesta de Vantage</p>
        <strong className="mt-1 block text-xl font-semibold tabular-nums">{decimal(snapshot.averageProviderDays, 'días')}</strong>
        <p className="mt-1 text-xs text-white/60">{integer(snapshot.providerSample)} radicaciones con respuesta vigente</p>
      </div>
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="rounded-xl border border-white/10 p-4">
        <h3 className="text-sm font-semibold">Pendientes por etapa · {integer(snapshot.pending)}</h3>
        <div className="mt-4 space-y-3">
          {VANTAGE_PENDING_STAGES.map(stage => <div key={stage}>
            <div className="flex justify-between gap-2 text-xs text-white/75"><span>{VANTAGE_PENDING_LABELS[stage]}</span><strong className="tabular-nums">{integer(snapshot.stages[stage])}</strong></div>
            <div className="mt-1.5 h-1.5 rounded-full bg-white/10" aria-hidden="true"><div className="h-full rounded-full bg-[#e3b653] transition-[width] motion-reduce:transition-none" style={{ width: (100 * snapshot.stages[stage] / maxStage) + '%' }} /></div>
          </div>)}
        </div>
      </div>
      <div className={`rounded-xl border p-4 ${snapshot.overdue > 0 ? 'border-amber-400/30 bg-amber-400/[.035]' : 'border-white/10'}`}>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle size={18} className={snapshot.overdue ? 'text-amber-300' : 'text-white/55'} aria-hidden="true" /> Alertas de seguimiento · {integer(snapshot.overdue)}</h3>
        <p className="mt-1 text-xs text-white/65">Objetivos internos de seguimiento (horas corridas), no plazos garantizados por Vantage. Al superar 120 horas de espera de respuesta o desembolso, se encola un recordatorio interno.</p>
        {snapshot.alerts.length === 0 ? <p className="mt-4 text-sm text-white/70">No hay expedientes que superen los objetivos internos.</p> :
          <div className="mt-3 space-y-2">
            {snapshot.alerts.map(alert => <button type="button" key={alert.requestId} disabled={disabled} onClick={() => onOpen(alert)} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-left text-xs hover:border-[#e3b653] disabled:opacity-50">
              <span><strong className="block text-[#f0c668]">Solicitud {alert.requestId.slice(0, 8).toUpperCase()}</strong><span className="block text-white/70">{VANTAGE_PENDING_LABELS[alert.stage]}</span></span>
              <span className="text-amber-200 tabular-nums">{age(alert.elapsedHours)} · objetivo {age(alert.targetHours)}</span>
            </button>)}
            {snapshot.overdue > snapshot.alerts.length && <p className="text-xs text-white/65">Se muestran las {snapshot.alerts.length} prioridades más antiguas de {integer(snapshot.overdue)} alertas.</p>}
          </div>}
      </div>
    </div>
    <section className="rounded-xl border border-[#e3b653]/20 bg-black/20 p-4" aria-label="Indicadores del piloto">
      <h3 className="text-sm font-semibold text-[#f0c668]">Conversión y calidad del piloto</h3>
      <p className="mt-1 text-xs text-white/65">Base: expedientes retenidos y constancias externas vigentes. No es una proyección ni una tasa garantizada.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ['Estudios aprobados / solicitudes', snapshot.studyApproved, snapshot.total],
          ['Radicaciones / estudios aprobados', snapshot.filed, snapshot.studyApproved],
          ['Desembolsos / radicaciones', snapshot.disbursed, snapshot.filed],
          ['Desembolsos / solicitudes', snapshot.disbursed, snapshot.total],
        ] as const).map(([label,n,d])=><div key={label} className="rounded-lg border border-white/10 p-3">
          <p className="text-xs text-white/65">{label}</p>
          <strong className="mt-1 block text-lg tabular-nums">{d>0?(100*n/d).toLocaleString('es-CO',{maximumFractionDigits:1})+' %':'Sin base'}</strong>
          <p className="text-xs text-white/60">{integer(n)} de {integer(d)}</p>
        </div>)}
      </div>
      {snapshot.quality?<div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-emerald-300/20 p-3"><p className="text-xs text-white/65">Radicaciones con revisión previa registrada</p><strong className="mt-1 block text-lg text-emerald-200 tabular-nums">{integer(snapshot.quality.filedReviewed)}</strong></div>
        <div className="rounded-lg border border-amber-300/25 p-3"><p className="text-xs text-white/65">Radicaciones sin constancia previa</p><strong className="mt-1 block text-lg text-amber-200 tabular-nums">{integer(snapshot.quality.filedUnreviewed)}</strong></div>
        <p className="text-xs text-white/60 sm:col-span-2">La revisión se compara con la fecha del registro local de radicación. Incluye casos históricos; no acredita la fecha de la gestión en el portal.</p>
      </div>:<p className="mt-3 text-xs text-amber-200">Indicadores de calidad no disponibles.</p>}
    </section>
    <div className="rounded-xl border border-white/10 p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Mail size={17} aria-hidden="true" /> Avisos automáticos y seguimiento externo</h3>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {([
          ['En cola', snapshot.notifications.queued],
          ['Procesando', snapshot.notifications.processing],
          ['Aceptados por correo', snapshot.notifications.accepted],
          ['Omitidos', snapshot.notifications.skipped],
          ['Fallidos', snapshot.notifications.failed],
        ] as const).map(([label, count]) => <div key={label}><strong className="block text-lg tabular-nums">{integer(count)}</strong><p className="text-xs text-white/60">{label}</p></div>)}
      </div>
      <p className="mt-2 text-xs text-white/60">Avisos genéricos sin resultado, monto ni datos del expediente. Aceptación del proveedor de correo no equivale a entrega.</p>
    </div>
  </section>;
}

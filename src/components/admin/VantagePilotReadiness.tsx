'use client';

import { useRef, useState } from 'react';
import { CheckCircle2, CircleAlert, ShieldCheck } from 'lucide-react';
import { PILOT_CHECKS, type PilotCheck, type PilotReadiness } from '@/lib/credit/vantage-pilot-readiness';

const stateLabels = { NONE: 'Sin aceptación', CURRENT: 'Aceptación interna vigente', STALE: 'Evidencia modificada · revisar de nuevo', WITHDRAWN: 'Aceptación retirada' };

export function VantagePilotReadiness({ snapshot, disabled, onChanged }: {
  snapshot: PilotReadiness | null; disabled: boolean; onChanged: () => void;
}) {
  const [checks, setChecks] = useState<Partial<Record<PilotCheck, boolean>>>({});
  const [confirm, setConfirm] = useState<'ACCEPT' | 'WITHDRAW' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const retry = useRef<{ action: 'ACCEPT' | 'WITHDRAW'; key: string } | null>(null);
  if (!snapshot || snapshot.criteriaVersion !== 1) return <section className="rounded-2xl border border-amber-400/30 bg-[#111720] p-5">
    <h2 className="font-semibold">Aceptación operativa del piloto Vantage</h2>
    <p role="status" className="mt-2 text-sm text-amber-200">No se pudo verificar la evidencia. No es posible registrar aceptación.</p>
  </section>;
  const c = snapshot.counts;
  const gates = [
    { label: 'Desembolso conciliado (mínimo 1)', actual: c.reconciledDisbursements, pass: c.reconciledDisbursements >= 1 },
    { label: 'Radicaciones sin revisión previa', actual: c.unreviewedFilings, pass: c.unreviewedFilings === 0 },
    { label: 'Resultados finales sin conciliar', actual: c.unmatchedTerminal, pass: c.unmatchedTerminal === 0 },
    { label: 'Incidencias externas abiertas', actual: c.openIncidents, pass: c.openIncidents === 0 },
    { label: 'Correcciones documentales pendientes', actual: c.unresolvedCorrections, pass: c.unresolvedCorrections === 0 },
    { label: 'Etapas con seguimiento vencido', actual: c.overdue, pass: c.overdue === 0 },
  ];
  const allChecked = Object.keys(PILOT_CHECKS).every(key => checks[key as PilotCheck] === true);
  const canAccept = snapshot.eligible && snapshot.acceptance.state !== 'CURRENT';
  const canWithdraw = ['CURRENT', 'STALE'].includes(snapshot.acceptance.state);
  async function submit() {
    if (!snapshot || !confirm || disabled || pending.current || (confirm === 'ACCEPT' && (!canAccept || !allChecked)) || (confirm === 'WITHDRAW' && !canWithdraw)) return;
    const action = confirm;
    if (retry.current?.action !== action) retry.current = { action, key: crypto.randomUUID() };
    pending.current = true; setBusy(true); setMessage('');
    try {
      const res = await fetch('/api/admin/vantage-credit/pilot-readiness', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fingerprint: snapshot.fingerprint, expectedDecision: snapshot.acceptance.id, action,
          checks: action === 'ACCEPT' ? checks : {}, idempotencyKey: retry.current.key, confirmed: true }),
      });
      if (res.ok) { setMessage('Constancia registrada. Actualizando evidencia.'); setConfirm(null); onChanged(); }
      else if (res.status === 409) { setMessage('La evidencia cambió o existe un bloqueo. Se requiere una nueva revisión.'); setConfirm(null); onChanged(); }
      else setMessage('No se confirmó la constancia. Verifica la sesión y vuelve a intentar.');
    } catch { setMessage('Conexión interrumpida. Puedes repetir la misma acción sin duplicar el registro.'); }
    finally { pending.current = false; setBusy(false); }
  }
  return <section className="space-y-4 rounded-2xl border border-[#e3b653]/25 bg-[#111720] p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck size={20} className="text-[#e3b653]" aria-hidden="true"/> Aceptación operativa del piloto Vantage</h2>
        <p className="mt-1 text-sm text-white/65">Evidencia de los expedientes retenidos durante un año, independiente de los filtros. Es un control interno, no una autorización de desembolso ni de lanzamiento comercial.</p></div>
      <span className={`rounded-full border px-3 py-1 text-sm ${snapshot.eligible ? 'border-emerald-400/30 text-emerald-200' : 'border-amber-400/30 text-amber-200'}`}>{snapshot.eligible ? 'Controles objetivos completos' : 'Piloto pendiente de validación'}</span>
    </div>
    <p className="text-sm text-white/70">{c.requests} expedientes · {c.filed} radicados · {c.terminal} resultados finales</p>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {gates.map(g => <div key={g.label} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        {g.pass ? <CheckCircle2 size={19} className="shrink-0 text-emerald-300" aria-label="Cumple"/> : <CircleAlert size={19} className="shrink-0 text-amber-300" aria-label="Pendiente"/>}
        <span className="flex-1 text-sm text-white/75">{g.label}</span><strong className="text-lg tabular-nums">{g.actual}</strong>
      </div>)}
    </div>
    <p className="text-sm font-medium text-[#f0c668]">{stateLabels[snapshot.acceptance.state]}{snapshot.acceptance.recordedAt && ` · revisión ${snapshot.acceptance.revision} · ${new Date(snapshot.acceptance.recordedAt).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}`}</p>
    {!snapshot.eligible && <p className="text-sm text-white/65">Completa los controles y conserva evidencia real antes de aceptar el piloto. Los expedientes de prueba no acreditan una operación comercial.</p>}
    {canAccept && <fieldset disabled={disabled || busy} className="space-y-2 rounded-xl border border-white/10 p-3">
      <legend className="px-2 text-sm font-semibold">Comprobaciones humanas obligatorias</legend>
      {(Object.keys(PILOT_CHECKS) as PilotCheck[]).map(key => <label key={key} className="flex items-start gap-2 text-sm text-white/80">
        <input type="checkbox" className="mt-1 accent-[#e3b653]" checked={checks[key] === true} onChange={e => {setChecks(old => ({ ...old, [key]: e.target.checked })); setConfirm(null);}}/>{PILOT_CHECKS[key]}
      </label>)}
    </fieldset>}
    <div className="flex flex-wrap gap-2">
      {canAccept && <button type="button" disabled={disabled || busy || !allChecked} onClick={() => setConfirm('ACCEPT')} className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-40">Registrar aceptación interna</button>}
      {canWithdraw && <button type="button" disabled={disabled || busy} onClick={() => setConfirm('WITHDRAW')} className="min-h-11 rounded-xl border border-white/20 px-4 text-sm disabled:opacity-40">Retirar aceptación</button>}
    </div>
    {confirm && <div className="space-y-3 rounded-xl border border-amber-400/30 p-3">
      <p className="text-sm">{confirm === 'ACCEPT' ? 'Confirma que verificaste personalmente las cuatro comprobaciones. Esto no habilita ninguna nueva operación.' : 'Confirma el retiro de la aceptación interna. No modifica el estado de las solicitudes ni pausa la recepción.'}</p>
      <button type="button" disabled={disabled || busy} onClick={() => void submit()} className="mr-2 min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-semibold text-[#171207] disabled:opacity-40">{busy ? 'Registrando…' : 'Confirmar constancia'}</button>
      <button type="button" disabled={busy} onClick={() => setConfirm(null)} className="min-h-11 rounded-xl border border-white/20 px-4 text-sm">Cancelar</button>
    </div>}
    {message && <p role="status" className="text-sm text-amber-200">{message}</p>}
  </section>;
}

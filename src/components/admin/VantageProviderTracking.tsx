'use client';

import { useEffect, useRef, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { formatCop } from '@/lib/credit/vantage-credit';
import {
  allowedProviderEvents, effectiveProviderEvent, PROVIDER_HISTORY_LIMIT, PROVIDER_LABELS,
  type ProviderAdminEvent, type ProviderEventType,
} from '@/lib/credit/vantage-provider';

const field = 'mt-1 block w-full rounded-xl border border-white/15 bg-[#111720] p-3 text-sm text-white';
const button = 'min-h-11 rounded-xl border border-white/15 px-3 text-sm disabled:opacity-40';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const labels: Record<ProviderEventType, string> = {
  FILED: 'Registrar radicación', PROVIDER_APPROVED: 'Registrar aprobación de Vantage',
  PROVIDER_REJECTED: 'Registrar no aprobación de Vantage', DISBURSED: 'Registrar constancia de desembolso',
  VOID_LAST: 'Corregir último registro',
};

export function VantageProviderTracking({ requestId, history, disabled, onChanged }: {
  requestId: string; history: ProviderAdminEvent[]; disabled: boolean; onChanged: () => void;
}) {
  const current = effectiveProviderEvent(history);
  const version = Math.max(0, ...history.map(e => e.sequence));
  const [action, setAction] = useState<ProviderEventType | null>(null);
  const [reference, setReference] = useState('');
  const [evidence, setEvidence] = useState('');
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const key = useRef('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (action && node && !node.open) node.showModal();
    return () => { if (node?.open) node.close(); };
  }, [action]);

  function begin(event: ProviderEventType) {
    setAction(event); setReference(current?.provider_reference ?? ''); setEvidence(''); setDate(today());
    setAmount(''); setConfirmed(false); setError(''); key.current = crypto.randomUUID();
  }
  function changed() {
    key.current = crypto.randomUUID(); setError(''); setConfirmed(false);
  }
  async function save() {
    if (!action || !confirmed || pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try {
      const res = await fetch('/api/admin/vantage-credit/provider', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: requestId, eventType: action, providerReference: reference, evidenceReference: evidence,
          occurredOn: date, amountCop: action === 'DISBURSED' ? Number(amount) : null,
          expectedVersion: version, idempotencyKey: key.current, confirmed,
        }),
      });
      if (res.ok) { setAction(null); onChanged(); }
      else if (res.status === 409) setError('El expediente cambió, la referencia ya existe o la acción no procede. Cierra y actualiza antes de continuar.');
      else if (res.status === 400) setError('Revisa los códigos, la fecha y el monto, si corresponde.');
      else setError('No se pudo confirmar el registro. Revisa tu sesión. Repetir sin cambiar datos conserva la misma clave.');
    } catch { setError('Conexión interrumpida. Puedes reintentar con los mismos datos; no se duplicará el registro.'); }
    finally { pending.current = false; setBusy(false); }
  }

  return (
    <section className="mt-4 rounded-xl border border-[#e3b653]/25 bg-black/20 p-4">
      <h4 className="flex items-center gap-2 text-sm font-semibold text-[#f0c668]"><ClipboardCheck size={18} aria-hidden="true" /> Seguimiento externo · Vantage</h4>
      <p className="mt-2 text-sm font-semibold">{current ? PROVIDER_LABELS[current.event_type] : 'Sin radicación registrada'}</p>
      <p className="mt-1 text-xs text-white/65">Registro manual de constancias externas. No envía el expediente, no aprueba créditos ni mueve dinero.</p>
      {current && <p className="mt-2 break-all text-xs text-white/75">Referencia {current.provider_reference} · Fecha {current.occurred_on}{current.disbursed_amount_cop !== null ? ' · ' + formatCop(current.disbursed_amount_cop) : ''}</p>}
      {history.length > 0 && <details className="mt-3 text-xs text-white/75">
        <summary className="cursor-pointer font-semibold">Historial de constancias ({history.length})</summary>
        <ol className="mt-2 space-y-2">
          {[...history].sort((a, b) => b.sequence - a.sequence).map(e => <li key={e.sequence} className="break-words rounded-lg border border-white/10 p-2">
            <strong>#{e.sequence} · {PROVIDER_LABELS[e.event_type]}</strong> · {e.occurred_on}
            <p>Referencia: {e.provider_reference} · Constancia: {e.evidence_reference}{e.voids_sequence !== null ? ' · Corrige #' + e.voids_sequence : ''}{e.disbursed_amount_cop !== null ? ' · ' + formatCop(e.disbursed_amount_cop) : ''}</p>
            <p>Registrado: {new Date(e.recorded_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</p>
          </li>)}
        </ol>
      </details>}
      {version >= PROVIDER_HISTORY_LIMIT ? <p className="mt-3 text-sm text-amber-200">Límite de registros alcanzado. Escala el expediente al equipo de soporte.</p>
        : <div className="mt-3 flex flex-wrap gap-2">{allowedProviderEvents(current).map(event => <button type="button" key={event} disabled={disabled || busy} className={button} onClick={() => begin(event)}>{labels[event]}</button>)}</div>}
      {action && <dialog ref={dialog} aria-label={labels[action]} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-[#e3b653]/30 bg-[#111720] text-white shadow-2xl backdrop:bg-black/80" onCancel={e => { e.preventDefault(); if (!busy) setAction(null); }}>
        <form className="space-y-4 p-5" onSubmit={e => { e.preventDefault(); void save(); }}>
          <h3 className="text-lg font-semibold">{labels[action]}</h3>
          <p className="text-xs text-white/70">{action === 'VOID_LAST' ? 'La corrección anula el último registro local, conserva su historial y no altera el expediente externo.' : 'Registra únicamente una confirmación que hayas recibido de Vantage por un canal autorizado. No uses cédulas, teléfonos, enlaces ni datos bancarios como códigos.'}</p>
          <label className="block text-sm">Referencia externa del expediente
            <input className={field} required minLength={3} maxLength={80} readOnly={action !== 'FILED'} value={reference} disabled={busy} onChange={e => { changed(); setReference(e.target.value); }} />
          </label>
          <label className="block text-sm">{action === 'VOID_LAST' ? 'Código de constancia de corrección' : 'Código de constancia de Vantage'}
            <input className={field} required minLength={3} maxLength={120} value={evidence} disabled={busy} onChange={e => { changed(); setEvidence(e.target.value); }} />
          </label>
          <label className="block text-sm">{action === 'VOID_LAST' ? 'Fecha de corrección' : 'Fecha de la confirmación'}
            <input className={field} type="date" required max={today()} min={current?.occurred_on} readOnly={action === 'VOID_LAST'} value={date} disabled={busy} onChange={e => { changed(); setDate(e.target.value); }} />
          </label>
          {action === 'DISBURSED' && <label className="block text-sm">Monto efectivamente desembolsado por Vantage (COP)
            <input className={field} type="number" required min={1} max={150000000} step={1} value={amount} disabled={busy} onChange={e => { changed(); setAmount(e.target.value); }} />
          </label>}
          <label className="flex gap-2 text-sm text-white/80"><input type="checkbox" required checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />
            {action === 'VOID_LAST' ? 'Confirmo que el registro local es incorrecto y tengo constancia de la corrección.' : 'Confirmo que verifiqué la constancia externa antes de registrar este hecho.'}
          </label>
          {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => setAction(null)}>Cancelar</button>
            <button type="submit" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-black disabled:opacity-40" disabled={!confirmed || busy}>{busy ? 'Registrando…' : 'Confirmar registro'}</button>
          </div>
        </form>
      </dialog>}
    </section>
  );
}

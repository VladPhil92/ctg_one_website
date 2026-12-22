'use client';

import { useCallback, useEffect, useState } from 'react';
import { Rocket } from 'lucide-react';
import { formatCents } from '@/lib/format';

type Loan = { id: string; amount_cop: number; payment_reference: string; term_months: number };
type App = { id: string; loan_id: string; amount_cop: number; status: string; created_at: string };
type State = { enabled: boolean; availableCents: number; loans: Loan[]; applications: App[] };
const STATUS: Record<string, string> = { REQUESTED: 'En revisión', APPLIED: 'Aplicado', REJECTED: 'Rechazado', CANCELLED: 'Cancelado', REVERSED: 'Revertido' };
const ERRORS: Record<string, string> = {
  INSUFFICIENT_CREDIT: 'No tienes crédito suficiente.', OPEN_REQUEST: 'Ya tienes una solicitud en revisión para este mutuo.',
  AMOUNT_OUT_OF_RANGE: 'El monto debe ser menor al capital pendiente.', DISABLED: 'La aplicación de crédito no está activa.',
  LOAN_NOT_ELIGIBLE: 'Este mutuo no permite aplicar crédito.',
};

/** Solicita aplicar crédito de aceleración a un mutuo abierto que lo permita. Requiere consentimiento y aprobación de CTG One. */
export function AccelerationApplicationPanel() {
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [loanId, setLoanId] = useState('');
  const [amount, setAmount] = useState('');
  const [consentText, setConsentText] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/accelerate/applications', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      setState(await res.json());
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/accelerate/applications', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: res.ok, body: await res.json().catch(() => ({})) };
  }
  const amountCop = Number(amount);
  const valid = Boolean(loanId) && Number.isSafeInteger(amountCop) && amountCop >= 1;

  async function preview() {
    setBusy(true); setMsg(null);
    const r = await post({ action: 'request', loanId, amountCop });
    setBusy(false);
    if (r.ok && r.body.consentText) { setConsentText(r.body.consentText); setAccepted(false); } else setMsg(ERRORS[r.body.error] ?? 'No pudimos preparar la solicitud.');
  }
  async function submit() {
    setBusy(true);
    const r = await post({ action: 'request', loanId, amountCop, accept: true, idempotencyKey: crypto.randomUUID() });
    setBusy(false);
    if (r.ok) { setConsentText(null); setAmount(''); setMsg('Solicitud enviada. CTG One la revisará.'); await load(); } else setMsg(ERRORS[r.body.error] ?? 'No pudimos enviar la solicitud.');
  }
  async function cancel(id: string) {
    const r = await post({ action: 'cancel', id });
    setMsg(r.ok ? 'Solicitud cancelada.' : 'No pudimos cancelarla.');
    await load();
  }

  // Hidden entirely until CTG One turns the feature on and the user has an eligible mutuo or history.
  if (failed || !state || !state.enabled) return null;
  return (
    <section className="accountPanel">
      <div className="accountPanelHeader"><div>
        <p className="accountMicro"><Rocket size={12} aria-hidden="true" /> Aceleración</p>
        <h2>Aplicar crédito a un mutuo abierto</h2>
        <p>Tu crédito disponible: <strong>{formatCents(state.availableCents, 'COP')}</strong>. Aplicarlo reduce el capital pendiente de un mutuo que lo permita; no cambia el número de cuotas ni las fechas.</p>
      </div></div>
      {msg && <p role="status" className="mb-3 text-sm text-[#f0c668]">{msg}</p>}
      {state.loans.length === 0 ? <p className="text-sm text-white/65">Ninguno de tus mutuos abiertos permite aplicar crédito por ahora.</p> : (
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <label className="text-xs">Mutuo
            <select className="mt-1 block min-h-11 w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white" value={loanId} onChange={e => { setLoanId(e.target.value); setConsentText(null); }}>
              <option value="">Elige…</option>
              {state.loans.map(l => <option key={l.id} value={l.id}>{l.payment_reference} · {new Intl.NumberFormat('es-CO').format(l.amount_cop)} COP</option>)}
            </select></label>
          <label className="text-xs">Monto a aplicar (COP)
            <input className="mt-1 block min-h-11 w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white" inputMode="numeric" value={amount} onChange={e => { setAmount(e.target.value.replace(/\D/g, '')); setConsentText(null); }} /></label>
          <button type="button" disabled={!valid || busy} onClick={() => void preview()} className="min-h-11 self-end rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50">Revisar</button>
        </div>
      )}
      {consentText && (
        <div className="mt-4 rounded-2xl border border-white/10 p-4">
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs leading-5 text-white/80">{consentText}</pre>
          <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={accepted} onChange={e => setAccepted(e.target.checked)} /> Leí y acepto este consentimiento.</label>
          <button type="button" disabled={!accepted || busy} onClick={() => void submit()} className="mt-3 min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50">Enviar solicitud</button>
        </div>
      )}
      {state.applications.length > 0 && (
        <ul className="mt-4 space-y-2 text-sm">
          {state.applications.map(a => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{new Intl.NumberFormat('es-CO').format(a.amount_cop)} COP · {STATUS[a.status] ?? a.status} · {new Date(a.created_at).toLocaleDateString('es-CO')}</span>
              {a.status === 'REQUESTED' && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void cancel(a.id)}>Cancelar</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

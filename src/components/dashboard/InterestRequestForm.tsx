'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import type { InterestModality } from '@/lib/investment/interest-requests';

type Selection = { offering?: string; percentage?: string; amount?: number; term?: number };
const ERRORS: Record<string, string> = {
  OPEN_LIMIT: 'Ya tienes 5 solicitudes abiertas. Retira alguna o espera a que se cierre para registrar otra.',
  RATE_LIMIT: 'Registraste muchas solicitudes hoy. Intenta de nuevo mañana.',
  UNAUTHENTICATED: 'Tu sesión expiró. Inicia sesión de nuevo.',
  INVALID_REQUEST: 'Revisa los datos de la solicitud.',
};
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2)}`);

export function InterestRequestForm({ modality, selection, disabled = false, label }: { modality: InterestModality; selection: Selection; disabled?: boolean; label: string }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | 'created' | 'duplicate'>(null);
  const key = useRef(newKey());
  const id = useRef(`msg-${newKey().slice(0, 8)}`);

  async function submit() {
    setBusy(true); setError(null);
    try {
      const response = await fetch('/api/dashboard/investment-interests', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modality, ...selection, message: message.trim() || undefined, idempotencyKey: key.current }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(ERRORS[data.error] ?? 'No pudimos registrar la solicitud. Intenta de nuevo.'); return; }
      setDone(data.result?.duplicate ? 'duplicate' : 'created');
      key.current = newKey();
    } catch { setError('No pudimos registrar la solicitud. Revisa tu conexión e intenta de nuevo.'); }
    finally { setBusy(false); }
  }

  if (done) return <div role="status" className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-400/5 p-4 text-sm">
    <p className="flex items-center gap-2 font-semibold text-emerald-200"><CheckCircle2 size={16} aria-hidden="true" /> {done === 'duplicate' ? 'Ya tienes una solicitud abierta para esta opción.' : 'Solicitud registrada.'}</p>
    <p className="mt-1 text-white/70">Te contactaremos para confirmar disponibilidad y condiciones. No se realizó ningún cobro ni reserva.</p>
    <Link href="/dashboard/invertir/solicitudes" prefetch={false} className="mt-2 inline-flex min-h-11 items-center font-semibold text-[#e3b653]">Ver mis solicitudes</Link>
  </div>;

  return <div className="mt-4">
    <label htmlFor={id.current} className="text-xs text-white/60">Mensaje opcional (máx. 500)</label>
    <textarea id={id.current} value={message} maxLength={500} rows={2} onChange={e => setMessage(e.target.value)}
      className="mt-1 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 py-2 text-sm text-white focus:border-[#e3b653] focus:outline-none" />
    <button type="button" onClick={() => void submit()} disabled={busy || disabled}
      className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50">
      <Send size={16} aria-hidden="true" /> {busy ? 'Registrando…' : label}
    </button>
    <p className="mt-2 text-xs text-white/55">Es una solicitud de información sin compromiso: no realiza cobros, reservas ni contratos.</p>
    {error && <p role="alert" className="mt-2 text-sm text-amber-200">{error}</p>}
  </div>;
}

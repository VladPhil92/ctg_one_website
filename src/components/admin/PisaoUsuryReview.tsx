'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatCOP } from '@/lib/investment/interest-format';
import { formatBp } from '@/lib/investment/pisao-compliance';

type Finding = {
  loan_id: string; month_no: number; period_end: string; installment_status: 'PENDING' | 'PAID'; ceiling_bp: number;
  opening_balance_cop: number; agreed_interest_cop: number; allowed_interest_cop: number; excess_cop: number; action: string;
};
type Review = {
  seq: number; triggered_by: string; as_of: string; run_at: string; loans_checked: number; installments_checked: number;
  installments_uncovered: number; installments_with_excess: number; reduce_total_cop: number; refund_total_cop: number;
};
type Data = { state: 'NEVER_RUN' | 'NO_ACTIVE_LOANS' | 'STALE' | 'EXCESS' | 'CLEAN'; activeLoans: number; review: Review | null; findings: Finding[] };

const button = 'min-h-11 rounded-xl border border-[#e3b653]/50 px-4 text-sm font-semibold text-[#e3b653] disabled:opacity-50';
const ACTION_TEXT: Record<string, string> = {
  REDUCE_BEFORE_PAYMENT: 'Reducir antes de cobrar', REFUND_OR_APPLY_TO_PRINCIPAL: 'Devolver o imputar a capital',
};

export function PisaoUsuryReview() {
  const [data, setData] = useState<Data | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/pisao-loans/usury', { cache: 'no-store' }).catch(() => null);
    if (res?.ok) setData(await res.json()); else setMessage('No se pudo leer la revisión de usura.');
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run() {
    if (!window.confirm('¿Revisar ahora los mutuos vigentes contra el tope certificado?\n\nSolo calcula: no modifica cuotas ni cobra nada. Queda en auditoría.')) return;
    setBusy(true); setMessage(null);
    const res = await fetch('/api/admin/pisao-loans/usury', { method: 'POST' }).catch(() => null);
    if (!res?.ok) setMessage('No se pudo ejecutar la revisión.'); else await load();
    setBusy(false);
  }

  const r = data?.review;
  const ALERT: Partial<Record<Data['state'], string>> = {
    NEVER_RUN: 'Hay mutuos vigentes y nunca se ha revisado el tope de usura cuota a cuota. Ejecuta la revisión.',
    STALE: 'Se registró una certificación después de la última revisión. Ejecuta la revisión otra vez.',
    EXCESS: 'Hay cuotas con intereses por encima del tope de usura certificado. Según la cláusula 5 el exceso se reduce de pleno derecho; el sistema no lo corrige ni lo cobra: decide con el abogado.',
  };
  return <section className="mt-5 rounded-2xl border border-white/10 bg-[#101315] p-4" aria-label="Revisión de usura por cuota">
    <h2 className="font-outfit text-lg font-semibold">Tope de usura por cuota (mutuos vigentes)</h2>
    <p className="mt-1 text-xs text-white/60">Compara el interés de cada cuota ya causada con el tope certificado para su rango de monto al cierre del periodo. Corre sola al registrar una certificación. Solo detecta y calcula.</p>
    {data && ALERT[data.state] && <p role="alert" className="mt-3 rounded-xl border border-amber-400/40 p-3 text-sm text-amber-200">{ALERT[data.state]}</p>}
    {data?.state === 'CLEAN' && <p className="mt-3 text-sm text-emerald-300">Sin excesos en las cuotas revisadas.</p>}
    {data?.state === 'NO_ACTIVE_LOANS' && <p className="mt-3 text-sm text-white/70">No hay mutuos vigentes que revisar.</p>}
    {r && <>
      <p className="mt-2 text-xs text-white/65">Última revisión: {new Date(r.run_at).toLocaleString('es-CO')} ({r.triggered_by === 'CERTIFICATION' ? 'al registrar certificación' : 'manual'}). Mutuos: {r.loans_checked} · cuotas causadas: {r.installments_checked}.</p>
      {r.installments_uncovered > 0 && <p className="mt-1 text-xs text-amber-200">{r.installments_uncovered} cuota(s) causada(s) sin certificación registrada para su periodo: no se pudieron juzgar.</p>}
      {r.installments_with_excess > 0 && <p className="mt-2 text-sm">Exceso por reducir en cuotas pendientes: <strong>{formatCOP(r.reduce_total_cop)}</strong> · por devolver o imputar a capital (cuotas pagadas): <strong>{formatCOP(r.refund_total_cop)}</strong></p>}
    </>}
    {data && data.findings.length > 0 && <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs">
      <caption className="sr-only">Cuotas con exceso sobre el tope de usura</caption>
      <thead className="text-white/60"><tr><th className="py-1 pr-3">Mutuo</th><th className="pr-3">Cuota</th><th className="pr-3">Cierre</th><th className="pr-3">Tope E.A.</th><th className="pr-3">Pactado</th><th className="pr-3">Máximo</th><th className="pr-3">Exceso</th><th>Acción</th></tr></thead>
      <tbody>{data.findings.map(f => <tr key={`${f.loan_id}-${f.month_no}`} className="border-t border-white/10">
        <td className="py-1 pr-3 font-mono">{f.loan_id.slice(0, 8)}</td><td className="pr-3">{f.month_no} ({f.installment_status === 'PAID' ? 'pagada' : 'pendiente'})</td><td className="pr-3">{f.period_end}</td>
        <td className="pr-3">{formatBp(f.ceiling_bp)}</td><td className="pr-3">{formatCOP(f.agreed_interest_cop)}</td><td className="pr-3">{formatCOP(f.allowed_interest_cop)}</td>
        <td className="pr-3 font-semibold text-amber-200">{formatCOP(f.excess_cop)}</td><td>{ACTION_TEXT[f.action] ?? f.action}</td></tr>)}</tbody>
    </table></div>}
    <button type="button" disabled={busy} onClick={() => void run()} className={`${button} mt-3`}>Revisar ahora</button>
    {message && <p role="status" className="mt-3 text-sm text-amber-200">{message}</p>}
  </section>;
}

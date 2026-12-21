'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PISAO_LOAN_STATUS_LABEL, isPisaoLoanStatus, type PisaoLoanStatus } from '@/lib/investment/pisao-loans';
import { formatCOP, groupCopDigits, parseAmountDigits } from '@/lib/investment/interest-format';
import { isFinancingTerm, isValidFinancingAmount } from '@/lib/investment/private-financing';

type Loan = {
  id: string; amount_cop: number; term_months: number; status: string; payment_reference: string; accepted_at: string; expires_at: string;
  proof_submitted_at: string | null; confirmed_at: string | null; review_note: string | null; contract_snapshot: string;
};
type Installment = { loan_id: string; month_no: number; due_date: string; interest_cop: number; principal_cop: number; status: string; paid_at: string | null };
const ERRORS: Record<string, string> = {
  DISABLED: 'El mutuo no está habilitado por ahora.', KYC_REQUIRED: 'Necesitas la identidad verificada para continuar.',
  OPEN_LIMIT: 'Ya tienes 3 solicitudes abiertas. Complétalas o espera su vencimiento.', INVALID_REQUEST: 'Revisa el monto ($100.000 a $100.000.000) y el plazo.',
  PROOF_DUPLICATE: 'Ese comprobante ya fue usado en otra solicitud.', EXPIRED: 'La solicitud venció. Crea una nueva.', STATE_INVALID: 'La solicitud ya no admite comprobante.',
  TYPE_MISMATCH: 'El archivo no coincide con su tipo (JPG, PNG, WebP o PDF).', UNSUPPORTED_TYPE: 'Usa JPG, PNG, WebP o PDF.', TOO_LARGE: 'El archivo supera 8 MB.', RATE_LIMITED: 'Demasiados intentos. Espera un momento.',
};
const fmt = (v: string) => new Date(v).toLocaleString('es-CO');

export function PisaoLoanFlow({ initialAmount, initialTerm }: { initialAmount?: number; initialTerm?: number }) {
  const [enabled, setEnabled] = useState(false);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [amount, setAmount] = useState(initialAmount ? groupCopDigits(String(initialAmount)) : '');
  const [term, setTerm] = useState<number>(initialTerm && isFinancingTerm(initialTerm) ? initialTerm : 12);
  const [contract, setContract] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useRef<string>('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard/pisao-loans', { cache: 'no-store' });
      if (!res.ok) return;
      const body = await res.json();
      setEnabled(Boolean(body.enabled)); setLoans(body.loans ?? []); setInstallments(body.installments ?? []);
    } catch { /* the section stays hidden if the read fails */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const value = Number(parseAmountDigits(amount));
  const selectionValid = isValidFinancingAmount(value) && isFinancingTerm(term);

  async function post(accept: boolean) {
    setBusy(true); setError(null);
    try {
      if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
      const res = await fetch('/api/dashboard/pisao-loans', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: value, term, accept, idempotencyKey: idempotencyKey.current }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo continuar.');
      if (accept) { setContract(null); setAccepted(false); idempotencyKey.current = ''; await load(); }
      else setContract(body.contractText);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo continuar.'); if (accept) setAccepted(false); }
    setBusy(false);
  }

  async function upload(loan: Loan, file: File | undefined) {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/dashboard/pisao-loans/${loan.id}/proof`, {
        method: 'POST', headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) }, body: file,
      });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo enviar el comprobante.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo enviar el comprobante.'); }
    setBusy(false);
  }

  return <section className="mt-7 rounded-2xl border border-[#e3b653]/30 bg-[#101315] p-5 sm:p-6" aria-labelledby="pisao-mutuo-title">
    <h2 id="pisao-mutuo-title" className="font-outfit text-xl font-semibold">Invertir con mutuo a Grupo PISÁO</h2>
    <p className="mt-2 text-sm leading-6 text-white/70">Firmas el contrato con Grupo PISÁO Food &amp; Drinks S.A.S., pagas al QR de PISÁO y subes el comprobante. Tu inversión solo se activa cuando PISÁO confirma que recibió exactamente el monto. Existe riesgo de incumplimiento.</p>
    {!enabled && loans.length === 0 && <p className="mt-3 rounded-xl border border-white/10 p-3 text-sm text-white/70">La inversión en línea con contrato digital aún no está habilitada. Mientras tanto puedes consultar las condiciones por correo.</p>}
    {error && <p role="alert" className="mt-3 rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">{error}</p>}
    {enabled && !contract && <div className="mt-4 grid gap-3 sm:grid-cols-3">
      <label className="text-sm text-white/70">Monto (COP)
        <input inputMode="numeric" autoComplete="off" placeholder="10'000.000" value={amount} onChange={e => setAmount(groupCopDigits(e.target.value))} className="mt-1 min-h-11 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 text-white" /></label>
      <label className="text-sm text-white/70">Plazo
        <select value={term} onChange={e => setTerm(Number(e.target.value))} className="mt-1 min-h-11 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 text-white">
          {[12, 24, 36].map(t => <option key={t} value={t}>{t} meses</option>)}</select></label>
      <button type="button" disabled={busy || !selectionValid} onClick={() => void post(false)} className="min-h-11 self-end rounded-xl bg-[#e3b653] px-5 text-sm font-bold text-[#171207] disabled:opacity-50">Continuar</button>
    </div>}
    {contract && <div className="mt-4">
      <p className="text-sm font-semibold">Revisa el contrato por {formatCOP(value)} a {term} meses</p>
      <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-[#080a0c] p-4 text-xs leading-5 text-white/80">{contract}</pre>
      <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" checked={accepted} disabled={busy}
        onChange={e => { setAccepted(e.target.checked); if (e.target.checked) void post(true); }} className="mt-1 h-5 w-5" />
        <span><strong>Acepto y firmo electrónicamente este contrato.</strong> Al marcar esta casilla firmo con la fecha y hora de hoy, y paso a ver el QR de pago. Leí el contrato completo y sus riesgos.</span></label>
      <div className="mt-3 flex gap-3">
        <button type="button" disabled={busy} onClick={() => { setContract(null); setAccepted(false); }} className="min-h-11 rounded-xl border border-white/20 px-5 text-sm">Cancelar</button>
      </div>
    </div>}
    <ul className="mt-5 space-y-4">
      {loans.map(loan => {
        const status = isPisaoLoanStatus(loan.status) ? loan.status as PisaoLoanStatus : null;
        const rows = installments.filter(i => i.loan_id === loan.id);
        return <li key={loan.id} className="rounded-xl border border-white/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{formatCOP(Number(loan.amount_cop))} · {loan.term_months} meses</p>
            <span className="rounded-full border border-white/15 px-3 py-1 text-xs font-semibold">{status ? PISAO_LOAN_STATUS_LABEL[status] : loan.status}</span>
          </div>
          <p className="mt-1 text-xs text-white/60">Firmado el {fmt(loan.accepted_at)} · Referencia {loan.payment_reference}</p>
          {loan.status === 'AWAITING_PAYMENT' && <div className="mt-3 grid gap-4 sm:grid-cols-[180px_1fr]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/api/wallet/payment-qr" alt="QR de pago de Grupo PISÁO" width={180} height={180} className="rounded-xl bg-white p-2" />
            <div className="text-sm leading-6 text-white/80">
              <p>Paga exactamente <strong>{formatCOP(Number(loan.amount_cop))}</strong> al QR de PISÁO (Bre-B @grupopisaofood) e incluye la referencia <strong>{loan.payment_reference}</strong> en el mensaje.</p>
              <p className="text-xs text-white/60">Tienes hasta {fmt(loan.expires_at)} para subir el comprobante.</p>
              <label className="mt-2 inline-block text-sm font-semibold text-[#e3b653]">Subir comprobante (JPG, PNG, WebP o PDF, máx. 8 MB)
                <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={e => void upload(loan, e.target.files?.[0])} className="mt-1 block text-xs text-white/80" /></label>
            </div></div>}
          {loan.status === 'PAYMENT_SUBMITTED' && <p className="mt-3 text-sm text-white/75">Recibimos tu comprobante. PISÁO lo valida contra su banco y tu inversión se activa al confirmar el recibo.</p>}
          {loan.review_note && (loan.status === 'REJECTED') && <p className="mt-3 text-sm text-amber-200">Motivo: {loan.review_note}</p>}
          {rows.length > 0 && <table className="mt-3 w-full text-left text-xs"><caption className="sr-only">Calendario de pagos</caption>
            <thead className="text-white/60"><tr><th scope="col">Mes</th><th scope="col">Vence</th><th scope="col">Interés</th><th scope="col">Capital</th><th scope="col">Estado</th></tr></thead>
            <tbody>{rows.map(r => <tr key={r.month_no} className="border-t border-white/10"><td>{r.month_no}</td><td>{r.due_date}</td><td>{formatCOP(Number(r.interest_cop))}</td><td>{formatCOP(Number(r.principal_cop))}</td><td>{r.status === 'PAID' ? `Pagado ${r.paid_at ? fmt(r.paid_at) : ''}` : 'Pendiente'}</td></tr>)}</tbody></table>}
          <details className="mt-3"><summary className="cursor-pointer text-xs text-[#e3b653]">Ver contrato firmado</summary>
            <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-xl bg-[#080a0c] p-3 text-xs text-white/75">{loan.contract_snapshot}</pre></details>
        </li>;
      })}
    </ul>
  </section>;
}

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, FileSignature, PartyPopper, QrCode, ShieldCheck, Wallet } from 'lucide-react';
import { PISAO_LOAN_STATUS_LABEL, isPisaoLoanStatus, type PisaoLoanStatus } from '@/lib/investment/pisao-loans';
import { formatCOP } from '@/lib/investment/interest-format';
import { isFinancingTerm, isValidFinancingAmount, projectPrivateFinancing } from '@/lib/investment/private-financing';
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
  const [readAll, setReadAll] = useState(false);
  const [justSigned, setJustSigned] = useState(false);
  const contractRef = useRef<HTMLPreElement>(null);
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
  const checkRead = useCallback(() => {
    const el = contractRef.current;
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setReadAll(true);
  }, []);
  useEffect(() => { setReadAll(false); if (contract) requestAnimationFrame(checkRead); }, [contract, checkRead]);

  const value = Number(amount.replace(/\D/g, ''));
  const projection = projectPrivateFinancing(value, term);
  const pending = loans.find(l => l.status === 'AWAITING_PAYMENT' || l.status === 'PAYMENT_SUBMITTED');
  const step = contract ? 2 : pending ? (pending.status === 'AWAITING_PAYMENT' ? 3 : 4) : 1;
  const steps = [['Monto y plazo', Wallet], ['Contrato', FileSignature], ['Pago', QrCode], ['Confirmación', ShieldCheck]] as const;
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
      if (accept) { setContract(null); setAccepted(false); idempotencyKey.current = ''; setJustSigned(true); await load(); }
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

  const input = 'mt-1 min-h-12 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 text-white transition-colors focus:border-[#e3b653] focus:outline-none focus:ring-2 focus:ring-[#e3b653]/20';
  return <section className="mt-7 rounded-3xl border border-[#e3b653]/30 bg-[#101315] p-5 sm:p-7" aria-labelledby="pisao-mutuo-title">
    <h2 id="pisao-mutuo-title" className="font-outfit text-2xl font-semibold">Da el paso: invierte con PISÁO</h2>
    <p className="mt-2 text-sm leading-6 text-white/75">Cuatro pasos sencillos: eliges tu monto, firmas el contrato con Grupo PISÁO Food &amp; Drinks S.A.S., pagas con el QR de PISÁO y subes tu comprobante. Tu inversión se activa cuando PISÁO confirma el recibo del monto exacto. Las condiciones completas constan en el contrato.</p>
    <ol className="mt-5 grid grid-cols-4 gap-2" aria-label="Progreso de tu inversión">
      {steps.map(([label, Icon], idx) => {
        const n = idx + 1; const done = n < step; const current = n === step;
        return <li key={label} aria-current={current ? 'step' : undefined} className="flex flex-col items-center text-center">
          <span className={'flex h-10 w-10 items-center justify-center rounded-full border text-sm font-bold transition-all duration-300 ' + (done ? 'border-[#e3b653] bg-[#e3b653] text-[#171207]' : current ? 'border-[#e3b653] bg-[#e3b653]/15 text-[#e3b653] ring-4 ring-[#e3b653]/15' : 'border-white/20 text-white/50')}>
            {done ? <Check size={18} aria-hidden="true" /> : <Icon size={18} aria-hidden="true" />}</span>
          <span className={'mt-1 text-[11px] leading-tight sm:text-xs ' + (current ? 'font-semibold text-white' : 'text-white/60')}>{label}</span>
          <span className="sr-only">{done ? ' (completado)' : current ? ' (paso actual)' : ''}</span>
        </li>;
      })}
    </ol>
    {!enabled && loans.length === 0 && <p className="mt-4 rounded-xl border border-white/10 p-3 text-sm text-white/70">La inversión en línea con contrato digital aún no está habilitada. Mientras tanto puedes consultar las condiciones por correo.</p>}
    {error && <p role="alert" className="mutuo-rise mt-4 rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">{error}</p>}
    {justSigned && <div className="mutuo-pop relative mt-4 overflow-hidden rounded-2xl border border-[#e3b653]/50 bg-gradient-to-r from-[#e3b653]/20 to-[#e3b653]/5 p-5" role="status">
      {[8, 18, 28, 38, 48, 58, 68, 78, 88].map((left, idx) => <span key={left} aria-hidden="true" className="mutuo-confetti" style={{ left: left + '%', background: idx % 2 ? '#e3b653' : '#fff3cf', animationDelay: (idx * 0.12) + 's', ['--mutuo-dx' as string]: (idx % 2 ? 24 : -24) + 'px' }} />)}
      <p className="flex items-center gap-2 font-outfit text-xl font-semibold text-[#e3b653]"><PartyPopper size={22} aria-hidden="true" /> ¡Felicitaciones, firmaste tu contrato!</p>
      <p className="mt-1 text-sm text-white/85">Diste el paso más importante. Ahora paga con el QR de PISÁO y sube tu comprobante: en cuanto PISÁO confirme el recibo, tu inversión empieza a trabajar para ti.</p>
    </div>}
    {enabled && !contract && <div className="mt-5">
      <p className="text-sm font-semibold text-white/90">Paso 1 · Elige tu monto y plazo</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        <label className="text-sm text-white/70">Monto (COP)
          <input inputMode="numeric" autoComplete="off" value={amount} onChange={e => setAmount(e.target.value.replace(/\D/g, '').slice(0, 12))} className={input} /></label>
        <div className="text-sm text-white/70 sm:col-span-2"><span id="mutuo-term-label">Plazo</span>
          <div className="mt-1 grid grid-cols-3 gap-2" role="group" aria-labelledby="mutuo-term-label">{[12, 24, 36].map(t =>
            <button type="button" key={t} aria-pressed={term === t} onClick={() => setTerm(t)}
              className={'min-h-12 rounded-xl border text-sm font-semibold transition-all hover:-translate-y-0.5 ' + (term === t ? 'border-[#e3b653] bg-[#e3b653] text-[#171207]' : 'border-white/20 text-white hover:border-[#e3b653]')}>{t} meses</button>)}</div></div>
      </div>
      {amount !== '' && !selectionValid && <p className="mt-2 text-xs text-amber-200">Ingresa un monto entre $100.000 y $100.000.000.</p>}
      {projection && <div className="mutuo-rise mt-4 rounded-2xl border border-[#e3b653]/30 bg-[#e3b653]/5 p-4" aria-live="polite" key={`${value}-${term}`}>
        <p className="text-xs font-medium uppercase tracking-wide text-[#e3b653]">Resumen de tu inversión</p>
        <dl className="mt-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-white/60">Inviertes</dt><dd className="font-semibold">{formatCOP(value)}</dd></div>
          <div><dt className="text-xs text-white/60">Plazo</dt><dd className="font-semibold">{term} meses</dd></div>
          <div><dt className="text-xs text-white/60">Interés mensual inicial</dt><dd className="font-semibold">{formatCOP(projection.rows[0].interest)}</dd></div>
          <div><dt className="text-xs text-white/60">Total estimado</dt><dd className="font-semibold text-[#e3b653]">{formatCOP(projection.totalReceived)}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-white/65">3% mensual (42,58% efectivo anual) sobre saldo pendiente. Tu capital vuelve en los meses {term - 2}, {term - 1} y {term}. El calendario definitivo consta en el contrato.</p>
      </div>}
      <button type="button" disabled={busy || !selectionValid} onClick={() => void post(false)} className="mt-4 min-h-12 w-full rounded-xl bg-[#e3b653] px-5 text-base font-bold text-[#171207] transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#e3b653]/20 disabled:opacity-50 disabled:hover:translate-y-0 sm:w-auto">{busy ? 'Preparando tu contrato…' : 'Continuar al contrato'}</button>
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
    {contract && <div className="mutuo-rise mt-5">
      <p className="text-sm font-semibold">Paso 2 · Lee y firma tu contrato por {formatCOP(value)} a {term} meses</p>
      <p className="mt-1 text-xs text-white/65">Léelo completo: al llegar al final se habilita la firma.</p>
      <pre ref={contractRef} onScroll={checkRead} tabIndex={0} aria-label="Texto completo del contrato" className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-[#080a0c] p-4 text-xs leading-5 text-white/80 focus:border-[#e3b653] focus:outline-none">{contract}</pre>
      {!readAll && <p className="mt-2 text-xs text-[#e3b653]">Desplázate hasta el final del contrato para habilitar la firma.</p>}
      <label className={'mt-3 flex items-start gap-2 rounded-xl border p-3 text-sm transition-colors ' + (readAll ? 'border-[#e3b653]/50 bg-[#e3b653]/5' : 'border-white/10 opacity-60')}><input type="checkbox" checked={accepted} disabled={busy || !readAll}
        onChange={e => { setAccepted(e.target.checked); if (e.target.checked) void post(true); }} className="mt-1 h-5 w-5" />
        <span><strong>Acepto y firmo electrónicamente este contrato.</strong> Al marcar esta casilla firmo con la fecha y hora de hoy, y paso a ver el QR de pago. Leí el contrato completo y sus riesgos.</span></label>
      <div className="mt-3 flex gap-3">
        <button type="button" disabled={busy} onClick={() => { setContract(null); setAccepted(false); }} className="min-h-11 rounded-xl border border-white/20 px-5 text-sm transition-colors hover:border-[#e3b653]">Volver</button>
      </div>
    </div>}
    <ul className="mt-5 space-y-4">
      {loans.map(loan => {
        const status = isPisaoLoanStatus(loan.status) ? loan.status as PisaoLoanStatus : null;
        const rows = installments.filter(i => i.loan_id === loan.id);
        return <li key={loan.id} className="mutuo-rise rounded-2xl border border-white/10 p-4">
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
              <label className="mt-3 inline-block text-sm font-semibold text-[#e3b653]">Subir comprobante (JPG, PNG, WebP o PDF, máx. 8 MB)
                <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={e => void upload(loan, e.target.files?.[0])} className="mt-1 block text-xs text-white/80" /></label>
            </div></div>}
          {loan.status === 'PAYMENT_SUBMITTED' && <p className="mt-3 rounded-xl bg-[#e3b653]/10 p-3 text-sm text-white/85">¡Recibimos tu comprobante! PISÁO lo valida contra su banco y tu inversión se activa al confirmar el recibo.</p>}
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

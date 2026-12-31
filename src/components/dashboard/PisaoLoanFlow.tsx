'use client';

import { bogotaToday, daysBetween, isInstallmentOverdue } from '@/lib/investment/pisao-overdue';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, FileSignature, Loader2, PartyPopper, QrCode, ShieldCheck, Wallet } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { PISAO_LOAN_STATUS_LABEL, isPisaoLoanStatus, type PisaoLoanStatus } from '@/lib/investment/pisao-loans';
import { formatCOP, groupCopDigits, parseAmountDigits } from '@/lib/investment/interest-format';
import { PISAO_AFFILIATION_DISCLOSURE, PISAO_RISK_WARNINGS_ES } from '@/lib/investment/pisao-compliance';
import { formatEffectiveAnnualRate, formatMonthlyRate, isFinancingTerm, isValidFinancingAmount, projectPrivateFinancing } from '@/lib/investment/private-financing';

type Loan = {
  id: string; amount_cop: number; term_months: number; status: string; payment_reference: string; accepted_at: string; expires_at: string;
  proof_submitted_at: string | null; confirmed_at: string | null; review_note: string | null; contract_snapshot: string;
};
type Installment = { loan_id: string; month_no: number; due_date: string; interest_cop: number; principal_cop: number; status: string; paid_at: string | null };
const ERRORS: Record<string, string> = {
  INVITATION_REQUIRED: 'Las nuevas inversiones son solo por invitación.', OFFER_LIMIT: 'La convocatoria está completa: no se reciben nuevas solicitudes.',
  RATE_UNAVAILABLE: 'Por ahora no se pueden firmar contratos nuevos. Intenta más adelante.',
  DISABLED: 'El mutuo no está habilitado por ahora.', KYC_REQUIRED: 'Necesitas la identidad verificada para continuar.',
  OPEN_LIMIT: 'Ya tienes 3 solicitudes abiertas. Complétalas o espera su vencimiento.', INVALID_REQUEST: 'Revisa el monto ($100.000 a $100.000.000) y el plazo.',
  PROOF_DUPLICATE: 'Ese comprobante ya fue usado en otra solicitud.', EXPIRED: 'La solicitud venció. Crea una nueva.', STATE_INVALID: 'La solicitud ya no admite comprobante.',
  TYPE_MISMATCH: 'El archivo no coincide con su tipo (JPG, PNG, WebP o PDF).', UNSUPPORTED_TYPE: 'Usa JPG, PNG, WebP o PDF.', TOO_LARGE: 'El archivo supera 8 MB.', RATE_LIMITED: 'Demasiados intentos. Espera un momento.',
};
const ERRORS_EN: Record<string, string> = {
  INVITATION_REQUIRED: 'New investments are by invitation only.', OFFER_LIMIT: 'This offer is full: no new requests are accepted.',
  RATE_UNAVAILABLE: 'New contracts cannot be signed right now. Please try later.',
  PROOF_DUPLICATE: 'That receipt was already used in another request.', EXPIRED: 'This request expired. Please create a new one.', STATE_INVALID: 'This request no longer accepts a receipt.',
  TYPE_MISMATCH: 'The file does not match its type (JPG, PNG, WebP or PDF).', UNSUPPORTED_TYPE: 'Use JPG, PNG, WebP or PDF.', TOO_LARGE: 'The file is larger than 8 MB.', TOO_LARGE_OR_EMPTY: 'The file is empty or larger than 8 MB.',
  RATE_LIMITED: 'Too many attempts. Please wait a moment.', UNAUTHENTICATED: 'Your session expired. Sign in again.', UPLOAD_FAILED: 'We could not store the file. Try again.', UNAVAILABLE: 'The service is unavailable right now. Try again in a few minutes.',
};
const PROOF_MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
const MAX_PROOF_BYTES = 8 * 1024 * 1024;
const fmt = (v: string) => new Date(v).toLocaleString('es-CO');

function ComplianceNotice() {
  return <aside aria-label="Aviso de vinculación y riesgos" className="mt-4 rounded-2xl border border-amber-400/40 bg-amber-400/5 p-4 text-sm leading-6 text-white/85">
    <p className="font-semibold text-amber-200">Antes de continuar, léelo con calma</p>
    <p className="mt-1" data-testid="pisao-affiliation-disclosure">{PISAO_AFFILIATION_DISCLOSURE}</p>
    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-white/75">{PISAO_RISK_WARNINGS_ES.map(w => <li key={w}>{w}</li>)}</ul>
  </aside>;
}

export function PisaoLoanFlow({ initialAmount, initialTerm }: { initialAmount?: number; initialTerm?: number }) {
  const { locale } = useLanguage();
  const en = locale !== 'es';
  const t = (es: string, enText: string) => en ? enText : es;
  const [enabled, setEnabled] = useState(false);
  const [invited, setInvited] = useState(false);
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
  const [uploading, setUploading] = useState<{ loanId: string; name: string } | null>(null);
  const [proofError, setProofError] = useState<{ loanId: string; message: string } | null>(null);
  const [proofDone, setProofDone] = useState<string | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const contractRef = useRef<HTMLPreElement>(null);
  const idempotencyKey = useRef<string>('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard/pisao-loans', { cache: 'no-store' });
      if (!res.ok) return;
      const body = await res.json();
      setEnabled(Boolean(body.enabled)); setInvited(Boolean(body.invited)); setLoans(body.loans ?? []); setInstallments(body.installments ?? []);
    } catch { /* the section stays hidden if the read fails */ }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const checkRead = useCallback(() => {
    const el = contractRef.current;
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setReadAll(true);
  }, []);
  useEffect(() => { setReadAll(false); if (contract) requestAnimationFrame(checkRead); }, [contract, checkRead]);

  const value = Number(parseAmountDigits(amount));
  const projection = projectPrivateFinancing(value, term);
  const pending = loans.find(l => l.status === 'AWAITING_PAYMENT' || l.status === 'PAYMENT_SUBMITTED');
  const step = contract ? 2 : pending ? (pending.status === 'AWAITING_PAYMENT' ? 3 : 5) : 1;
  const steps = [['Monto y plazo', Wallet], ['Contrato', FileSignature], ['Pago', QrCode], ['Comprobante enviado', ShieldCheck]] as const;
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

  async function upload(loan: Loan, input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    const fail = (message: string) => { setProofError({ loanId: loan.id, message }); input.value = ''; setUploading(null); };
    // Some phones report an empty MIME type; infer it from the extension.
    const mime = file.type || PROOF_MIME[file.name.split('.').pop()?.toLowerCase() ?? ''] || '';
    if (!Object.values(PROOF_MIME).includes(mime)) return fail(t(ERRORS.UNSUPPORTED_TYPE, ERRORS_EN.UNSUPPORTED_TYPE));
    if (file.size > MAX_PROOF_BYTES) return fail(t(ERRORS.TOO_LARGE, ERRORS_EN.TOO_LARGE));
    setUploading({ loanId: loan.id, name: file.name }); setProofError(null); setError(null);
    try {
      const res = await fetch(`/api/dashboard/pisao-loans/${loan.id}/proof`, {
        method: 'POST', headers: { 'Content-Type': mime, 'X-File-Name': encodeURIComponent(file.name) }, body: file,
      });
      const body = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) {
        const key = String(body.error ?? '');
        const es = ERRORS[key] ?? 'No se pudo enviar el comprobante. Intenta de nuevo.';
        return fail(en ? (ERRORS_EN[key] ?? 'We could not send your receipt. Please try again.') : es);
      }
      setProofDone(loan.id); setJustSigned(false); setUploading(null);
      await load();
      requestAnimationFrame(() => doneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    } catch { fail(t('Sin conexión o la subida se interrumpió. Revisa tu internet e intenta de nuevo.', 'Connection lost or the upload was interrupted. Check your internet and try again.')); }
  }

  const input = 'mt-1 min-h-12 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 text-white transition-colors focus:border-[#e3b653] focus:outline-none focus:ring-2 focus:ring-[#e3b653]/20';
  return <section className="mt-7 rounded-3xl border border-[#e3b653]/30 bg-[#101315] p-5 sm:p-7" aria-labelledby="pisao-mutuo-title">
    <h2 id="pisao-mutuo-title" className="font-outfit text-2xl font-semibold">Da el paso: invierte con PISÁO</h2>
    <p className="mt-2 text-sm leading-6 text-white/75">Cuatro pasos sencillos: eliges tu monto, firmas el contrato de crédito empresarial de fortalecimiento y expansión económica con Grupo PISÁO Food &amp; Drinks S.A.S., pagas con el QR de PISÁO y subes tu comprobante. Tu inversión se activa cuando PISÁO confirma el recibo del monto exacto. Las condiciones completas constan en el contrato.</p>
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
    {enabled && !invited && <p className="mt-4 rounded-xl border border-white/10 p-3 text-sm text-white/70">{t('Las nuevas inversiones son solo por invitación.', 'New investments are by invitation only.')}</p>}
    {error && <p role="alert" className="mutuo-rise mt-4 rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">{error}</p>}
    {justSigned && <div className="mutuo-pop relative mt-4 overflow-hidden rounded-2xl border border-[#e3b653]/50 bg-gradient-to-r from-[#e3b653]/20 to-[#e3b653]/5 p-5" role="status">
      {[8, 18, 28, 38, 48, 58, 68, 78, 88].map((left, idx) => <span key={left} aria-hidden="true" className="mutuo-confetti" style={{ left: left + '%', background: idx % 2 ? '#e3b653' : '#fff3cf', animationDelay: (idx * 0.12) + 's', ['--mutuo-dx' as string]: (idx % 2 ? 24 : -24) + 'px' }} />)}
      <p className="flex items-center gap-2 font-outfit text-xl font-semibold text-[#e3b653]"><PartyPopper size={22} aria-hidden="true" /> ¡Felicitaciones, firmaste tu contrato!</p>
      <p className="mt-1 text-sm text-white/85">Diste el paso más importante. Ahora paga con el QR de PISÁO y sube tu comprobante: en cuanto PISÁO confirme el recibo, tu inversión empieza a trabajar para ti.</p>
    </div>}
    {enabled && invited && !contract && <ComplianceNotice />}
    {enabled && invited && !contract && <div className="mt-5">
      <p className="text-sm font-semibold text-white/90">Paso 1 · Elige tu monto y plazo</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        <label className="text-sm text-white/70">Monto (COP)
          <input inputMode="numeric" autoComplete="off" placeholder="10'000.000" value={amount} onChange={e => setAmount(groupCopDigits(e.target.value).slice(0, 16))} className={input} /></label>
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
        <p className="mt-3 text-xs text-white/65">{isFinancingTerm(term) ? `${formatMonthlyRate(term)} mensual (${formatEffectiveAnnualRate(term)} efectivo anual)` : ''} sobre saldo pendiente. Tu capital vuelve en los meses {term - 2}, {term - 1} y {term}. El calendario definitivo consta en el contrato.</p>
      </div>}
      <button type="button" disabled={busy || !selectionValid} onClick={() => void post(false)} className="mt-4 min-h-12 w-full rounded-xl bg-[#e3b653] px-5 text-base font-bold text-[#171207] transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#e3b653]/20 disabled:opacity-50 disabled:hover:translate-y-0 sm:w-auto">{busy ? 'Preparando tu contrato…' : 'Continuar al contrato'}</button>
    </div>}
    {contract && <ComplianceNotice />}
    {contract && <div className="mutuo-rise mt-5">
      <p className="text-sm font-semibold">Paso 2 · Lee y firma tu contrato por {formatCOP(value)} a {term} meses</p>
      <p className="mt-1 text-xs text-white/65">Léelo completo: al llegar al final se habilita la firma.</p>
      <pre ref={contractRef} onScroll={checkRead} tabIndex={0} aria-label="Texto completo del contrato" className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-[#080a0c] p-4 text-xs leading-5 text-white/80 focus:border-[#e3b653] focus:outline-none">{contract}</pre>
      {!readAll && <p className="mt-2 text-xs text-[#e3b653]">Desplázate hasta el final del contrato para habilitar la firma.</p>}
      <label className={'mt-3 flex items-start gap-2 rounded-xl border p-3 text-sm transition-colors ' + (readAll ? 'border-[#e3b653]/50 bg-[#e3b653]/5' : 'border-white/10 opacity-60')}><input type="checkbox" checked={accepted} disabled={busy || !readAll}
        onChange={e => { setAccepted(e.target.checked); if (e.target.checked) void post(true); }} className="mt-1 h-5 w-5" />
        <span><strong>Acepto y firmo electrónicamente este contrato.</strong> Al marcar esta casilla firmo con la fecha y hora de hoy, y paso a ver el QR de pago. Leí el contrato completo, el aviso de vinculación entre PISÁO y CTG One y los riesgos.</span></label>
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
              <p className="mt-3 text-sm font-semibold text-white">{t('Último paso: sube tu comprobante', 'Last step: upload your receipt')}</p>
              <p className="text-xs text-white/60">{t('Al elegir el archivo se envía automáticamente; no hay otro botón que pulsar.', 'The file is sent automatically once you choose it; there is no other button to press.')}</p>
              <label className={'mt-2 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#e3b653] px-4 text-sm font-bold text-[#e3b653] transition-colors hover:bg-[#e3b653]/10 ' + (uploading ? 'pointer-events-none opacity-60' : '')}>
                {uploading?.loanId === loan.id ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" />{t('Enviando tu comprobante…', 'Sending your receipt…')}</> : t('Subir comprobante (JPG, PNG, WebP o PDF, máx. 8 MB)', 'Upload receipt (JPG, PNG, WebP or PDF, max 8 MB)')}
                <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy || Boolean(uploading)} onChange={e => void upload(loan, e.currentTarget)} className="sr-only" /></label>
              {uploading?.loanId === loan.id && <p role="status" className="mt-2 text-xs text-white/70">{uploading.name} · {t('no cierres esta pantalla.', 'please keep this screen open.')}</p>}
              {proofError?.loanId === loan.id && <p role="alert" className="mt-2 rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">{proofError.message}</p>}
            </div></div>}
          {loan.status === 'PAYMENT_SUBMITTED' && <div ref={proofDone === loan.id ? doneRef : undefined} role="status" className="mutuo-pop mt-3 rounded-2xl border border-[#e3b653]/50 bg-gradient-to-r from-[#e3b653]/20 to-[#e3b653]/5 p-4 text-sm text-white/85">
            <p className="flex items-center gap-2 font-outfit text-lg font-semibold text-[#e3b653]"><Check size={20} aria-hidden="true" />{t('¡Listo! Recibimos tu comprobante', 'Done! We received your receipt')}</p>
            <p className="mt-1">{t('Completaste todos los pasos de tu parte. Tu comprobante quedó en validación por PISÁO y CTG One; tu inversión se activa cuando se confirme el recibo del monto exacto.', 'You completed all of your steps. Your receipt is now being validated by PISÁO and CTG One; your investment activates once receipt of the exact amount is confirmed.')}</p>
            <p className="mt-2 text-xs text-white/70">{t('Referencia', 'Reference')}: <strong>{loan.payment_reference}</strong>{loan.proof_submitted_at ? ` · ${t('Enviado el', 'Sent on')} ${fmt(loan.proof_submitted_at)}` : ''}</p>
            <p className="mt-2 text-xs text-white/70">{t('¿Qué sigue? Te avisaremos por correo cuando PISÁO confirme, y aquí seguirás viendo el estado de tu solicitud. No necesitas volver a subir nada.', 'What happens next? We will email you when PISÁO confirms, and you can follow the status of your request here. You do not need to upload anything again.')}</p>
            <Link href="/dashboard/portafolio" prefetch={false} className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]">{t('Ver mi portafolio', 'View my portfolio')}</Link>
          </div>}
          {loan.review_note && (loan.status === 'REJECTED') && <p className="mt-3 text-sm text-amber-200">Motivo: {loan.review_note}</p>}
          {rows.length > 0 && <table className="mt-3 w-full text-left text-xs"><caption className="sr-only">Calendario de pagos</caption>
            <thead className="text-white/60"><tr><th scope="col">Mes</th><th scope="col">Vence</th><th scope="col">Interés</th><th scope="col">Capital</th><th scope="col">Estado</th></tr></thead>
            <tbody>{rows.map(r => <tr key={r.month_no} className="border-t border-white/10"><td>{r.month_no}</td><td>{r.due_date}</td><td>{formatCOP(Number(r.interest_cop))}</td><td>{formatCOP(Number(r.principal_cop))}</td><td>{r.status === 'PAID' ? `Pagado ${r.paid_at ? fmt(r.paid_at) : ''}` : isInstallmentOverdue(r) ? `Vencida hace ${daysBetween(r.due_date, bogotaToday())} d` : 'Pendiente'}</td></tr>)}</tbody></table>}
          <details className="mt-3"><summary className="cursor-pointer text-xs text-[#e3b653]">Ver contrato firmado</summary>
            <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-xl bg-[#080a0c] p-3 text-xs text-white/75">{loan.contract_snapshot}</pre></details>
        </li>;
      })}
    </ul>
  </section>;
}

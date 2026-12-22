'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, FileClock, Landmark, RefreshCw } from 'lucide-react';
import { bogotaToday, daysBetween, isInstallmentOverdue } from '@/lib/investment/pisao-overdue';
import { PISAO_LOAN_STATUS_LABEL, isPisaoLoanStatus, type PisaoLoanStatus } from '@/lib/investment/pisao-loans';

// Read-only view of the user's own PISÁO mutuos (pisao_loans). It is independent from Saldo CTG balances.
type Loan = { id: string; amount_cop: number; term_months: number; status: string; payment_reference: string; expires_at: string; confirmed_at: string | null; review_note: string | null };
type Installment = { loan_id: string; month_no: number; due_date: string; interest_cop: number; principal_cop: number; status: string; paid_at: string | null };

/** Whole pesos with a dot as thousands separator (1.000.000), independent of the runtime ICU data. */
export const pesos = (value: number) => '$' + Math.trunc(Math.abs(Number(value) || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const day = (iso: string) => new Date(iso + (iso.length === 10 ? 'T12:00:00-05:00' : '')).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' });

const TONE: Record<string, string> = {
  AWAITING_PAYMENT: 'border-[#e3b653]/40 bg-[#e3b653]/10 text-[#e3b653]', PAYMENT_SUBMITTED: 'border-sky-300/30 bg-sky-300/10 text-sky-200',
  ACTIVE: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200', COMPLETED: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200',
  REJECTED: 'border-white/20 bg-white/5 text-white/75', EXPIRED: 'border-white/20 bg-white/5 text-white/75',
};
const STATUS_TEXT: Record<string, string> = {
  AWAITING_PAYMENT: 'Esperando comprobante', PAYMENT_SUBMITTED: 'En revisión', ACTIVE: 'Activo', COMPLETED: 'Completado', REJECTED: 'Rechazado', EXPIRED: 'Vencido',
};

export function PisaoLoansOverview() {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loans, setLoans] = useState<Loan[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const res = await fetch('/api/dashboard/pisao-loans', { cache: 'no-store' });
      if (!res.ok) { setState('error'); return; }
      const body = await res.json();
      setLoans(Array.isArray(body.loans) ? body.loans : []); setInstallments(Array.isArray(body.installments) ? body.installments : []); setState('ready');
    } catch { setState('error'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return <section aria-labelledby="pisao-loans-title" className="my-5 rounded-2xl border border-[#e3b653]/25 bg-gradient-to-br from-[#182126] to-[#101315] p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="pisao-loans-title" className="flex items-center gap-2 font-outfit text-xl font-semibold"><Landmark className="text-[#e3b653]" size={20} aria-hidden="true" /> Mis mutuos con PISÁO</h2>
      <button type="button" onClick={() => void load()} disabled={state === 'loading'} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653] disabled:opacity-50"><RefreshCw size={16} aria-hidden="true" /> Recargar mis mutuos</button>
    </div>
    <p className="mt-1 text-xs text-white/60">Capital prestado a Grupo PISÁO. Es un registro aparte de tu Saldo CTG.</p>
    {state === 'loading' ? <p role="status" className="mt-4 text-sm text-white/65">Consultando tus mutuos…</p>
      : state === 'error' ? <p role="alert" className="mt-4 text-sm text-amber-200">No pudimos cargar tus mutuos en este momento. Usa Recargar para intentarlo de nuevo.</p>
      : loans.length === 0 ? <div className="mt-4 text-sm text-white/70">
        <p>Aún no tienes mutuos registrados.</p>
        <Link href="/dashboard/invertir/financiamiento" prefetch={false} className="mt-2 inline-flex min-h-11 items-center font-semibold text-[#e3b653]">Conocer el crédito empresarial con PISÁO</Link>
      </div> : <ul className="mt-4 space-y-4">{loans.map(loan => {
        const rows = installments.filter(i => i.loan_id === loan.id).sort((a, b) => a.month_no - b.month_no);
        const paid = rows.filter(r => r.status === 'PAID');
        const next = rows.find(r => r.status !== 'PAID');
        const interestTotal = rows.reduce((s, r) => s + Number(r.interest_cop), 0);
        const interestPaid = paid.reduce((s, r) => s + Number(r.interest_cop), 0);
        const label = isPisaoLoanStatus(loan.status) ? STATUS_TEXT[loan.status] ?? PISAO_LOAN_STATUS_LABEL[loan.status as PisaoLoanStatus] : loan.status;
        return <li key={loan.id} className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><p className="font-outfit text-2xl font-semibold text-[#e3b653]">{pesos(loan.amount_cop)}</p><p className="text-xs text-white/65">{loan.term_months} meses · Referencia {loan.payment_reference}</p></div>
            <span className={'rounded-full border px-3 py-1 text-xs font-semibold ' + (TONE[loan.status] ?? TONE.EXPIRED)}>{label}</span>
          </div>
          {loan.status === 'AWAITING_PAYMENT' && <div className="mt-3 text-sm text-white/80">
            <p className="flex items-start gap-2"><FileClock size={16} className="mt-1 shrink-0 text-[#e3b653]" aria-hidden="true" />Sube tu comprobante de pago para que lo revisemos. Tienes hasta el {day(loan.expires_at)}.</p>
            <Link href="/dashboard/invertir/financiamiento" prefetch={false} className="mt-2 inline-flex min-h-11 items-center rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]">Subir comprobante</Link>
          </div>}
          {loan.status === 'PAYMENT_SUBMITTED' && <p className="mt-3 text-sm text-white/80">Recibimos tu comprobante. Tu mutuo se activa cuando se confirme el monto exacto; te avisaremos por correo.</p>}
          {loan.status === 'REJECTED' && <div className="mt-3 text-sm text-white/80">
            {loan.review_note && <p>Motivo: {loan.review_note}</p>}
            <Link href="/dashboard/invertir/financiamiento" prefetch={false} className="mt-1 inline-flex min-h-11 items-center font-semibold text-[#e3b653]">Crear una nueva solicitud</Link>
          </div>}
          {loan.status === 'EXPIRED' && <div className="mt-3 text-sm text-white/80"><p>La solicitud venció sin comprobante.</p>
            <Link href="/dashboard/invertir/financiamiento" prefetch={false} className="mt-1 inline-flex min-h-11 items-center font-semibold text-[#e3b653]">Crear una nueva solicitud</Link></div>}
          {rows.length > 0 && <>
            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-white/10 p-3"><dt className="text-xs text-white/65">{next && isInstallmentOverdue(next) ? 'Pago vencido' : 'Próximo pago'}</dt>
                <dd className="mt-1 text-sm font-semibold">{next ? <>{day(next.due_date)}<span className="mt-0.5 block text-xs font-normal text-white/70">Interés {pesos(next.interest_cop)}{Number(next.principal_cop) > 0 ? ` · Capital ${pesos(next.principal_cop)}` : ''}</span></> : 'Sin pagos pendientes'}</dd></div>
              <div className="rounded-lg border border-white/10 p-3"><dt className="text-xs text-white/65">Intereses pagados</dt><dd className="mt-1 text-sm font-semibold text-[#e3b653]">{pesos(interestPaid)}</dd></div>
              <div className="rounded-lg border border-white/10 p-3"><dt className="text-xs text-white/65">Intereses del plazo</dt><dd className="mt-1 text-sm font-semibold">{pesos(interestTotal)}</dd></div>
            </dl>
            <p className="mt-3 text-xs text-white/65">Cuotas pagadas: {paid.length} de {rows.length}</p>
            <progress className="mt-1 h-2 w-full accent-[#e3b653]" value={paid.length} max={rows.length} aria-label="Cuotas pagadas" />
            <details className="mt-3"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-[#e3b653]"><CalendarDays size={16} aria-hidden="true" /> Calendario de cuotas</summary>
              <div className="overflow-x-auto"><table className="mt-1 w-full min-w-[420px] text-left text-xs"><caption className="sr-only">Calendario de cuotas del mutuo {loan.payment_reference}</caption>
                <thead className="text-white/60"><tr><th scope="col" className="py-1">Cuota</th><th scope="col">Fecha</th><th scope="col">Interés</th><th scope="col">Capital</th><th scope="col">Estado</th></tr></thead>
                <tbody>{rows.map(r => <tr key={r.month_no} className="border-t border-white/10"><td className="py-1.5">{r.month_no}</td><td>{day(r.due_date)}</td><td>{pesos(r.interest_cop)}</td><td>{pesos(r.principal_cop)}</td><td>{r.status === 'PAID' ? 'Pagada' : isInstallmentOverdue(r) ? <span className="font-semibold text-amber-200">Vencida hace {daysBetween(r.due_date, bogotaToday())} {daysBetween(r.due_date, bogotaToday()) === 1 ? 'día' : 'días'}</span> : 'Programada'}</td></tr>)}</tbody></table></div>
            </details>
          </>}
        </li>;
      })}</ul>}
    <Link href="/dashboard/invertir/financiamiento" prefetch={false} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-[#e3b653]">Contrato firmado y nuevas solicitudes</Link>
  </section>;
}

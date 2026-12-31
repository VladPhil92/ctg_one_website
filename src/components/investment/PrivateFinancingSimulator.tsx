'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CalendarCheck, Calculator, LoaderCircle, Sparkles } from 'lucide-react';
import { useCountUp } from './useCountUp';
import { useLanguage } from '@/contexts/LanguageContext';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { formatEffectiveAnnualRate, formatMonthlyRate, isValidFinancingAmount, privateFinancing, projectPrivateFinancing, type FinancingTerm } from '@/lib/investment/private-financing';

export function PrivateFinancingSimulator({
  initialAmount = 1_000_000, initialTerm = 12, inPanel = false,
}: { initialAmount?: number; initialTerm?: FinancingTerm; inPanel?: boolean }) {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const router = useRouter();
  const [amountText, setAmountText] = useState(String(initialAmount));
  const [term, setTerm] = useState<FinancingTerm>(initialTerm);
  const [checking, setChecking] = useState(false);
  const [authChoice, setAuthChoice] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const amount = /^\d+$/.test(amountText) ? Number(amountText) : NaN;
  const valid = isValidFinancingAmount(amount);
  const projection = projectPrivateFinancing(amount, term);
  const shownInterest = useCountUp(projection?.totalInterest ?? 0);
  const shownTotal = useCountUp(projection?.totalReceived ?? 0);
  const amountDisplay = !editing && /^\d+$/.test(amountText) ? new Intl.NumberFormat(es ? 'es-CO' : 'en-US', { maximumFractionDigits: 0 }).format(Number(amountText)) : amountText;
  const quickAmounts = [1_000_000, 5_000_000, 10_000_000, 50_000_000];
  const idp = inPanel ? 'panel' : 'public';
  const money = (n: number) => 'COP ' + new Intl.NumberFormat(es ? 'es-CO' : 'en-US', { maximumFractionDigits: 0 }).format(n);
  const destination = '/dashboard/invertir/financiamiento' + (valid ? '?' + new URLSearchParams({ monto: String(amount), plazo: String(term) }) : '');
  const next = encodeURIComponent(destination);

  async function invest() {
    if (!valid || checking) return;
    setError('');
    setChecking(true);
    try {
      if (!isSupabaseConfigured) {
        setError(es ? 'El acceso a cuentas no está disponible en este momento.' : 'Account access is currently unavailable.');
        return;
      }
      const { data: { user }, error: authError } = await createClient().auth.getUser();
      if (user && !authError) router.push(destination);
      else if (!authError || authError.name === 'AuthSessionMissingError' || authError.status === 401 || authError.status === 403) setAuthChoice(true);
      else setError(es ? 'No fue posible verificar tu sesión. Inténtalo de nuevo.' : 'Your session could not be verified. Please try again.');
    } catch {
      setError(es ? 'No fue posible verificar tu sesión. Inténtalo de nuevo.' : 'Your session could not be verified. Please try again.');
    } finally { setChecking(false); }
  }

  return (
    <section className="relative overflow-hidden rounded-3xl border border-[#e3b653]/30 bg-gradient-to-b from-[#1a2128] to-[#10151a] p-5 text-white shadow-[0_20px_60px_-30px_rgba(227,182,83,0.35)] sm:p-8" aria-label={es ? 'Simulador de financiamiento' : 'Financing simulator'}>
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e3b653]/15"><Calculator className="text-[#e3b653]" size={22} aria-hidden="true" /></span>
        <div>
          <h3 className="font-outfit text-2xl font-semibold">{es ? 'Haz crecer tu capital' : 'Grow your capital'}</h3>
          <p className="text-sm text-white/70">{es ? 'Elige cuánto y por cuánto tiempo. Mira tu proyección al instante.' : 'Choose how much and for how long. See your projection instantly.'}</p>
        </div>
      </div>
      <label htmlFor={idp + '-capital'} className="mt-6 block text-sm font-medium text-white/90">{es ? '¿Cuánto quieres invertir?' : 'How much do you want to invest?'}</label>
      <div className={'mt-2 flex items-center rounded-2xl border bg-[#0b1015] px-4 transition-colors focus-within:border-[#e3b653] focus-within:shadow-[0_0_0_3px_rgba(227,182,83,0.18)] ' + (valid ? 'border-white/20' : 'border-amber-300/60')}>
        <span className="pr-2 text-lg font-semibold text-[#e3b653]" aria-hidden="true">COP</span>
        <input id={idp + '-capital'} type="text" inputMode="numeric" autoComplete="off" value={amountDisplay} onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
          onChange={e => { setAmountText(e.target.value.replace(/\D/g, '').slice(0, 12)); setAuthChoice(false); setError(''); }}
          aria-invalid={!valid} aria-describedby={idp + '-range'}
          className="min-h-14 w-full bg-transparent text-2xl font-semibold focus:outline-none" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={es ? 'Montos sugeridos' : 'Suggested amounts'}>
        {quickAmounts.map(q => <button type="button" key={q} onClick={() => { setAmountText(String(q)); setAuthChoice(false); setError(''); }}
          className={'min-h-9 rounded-full border px-3 text-xs font-semibold transition-all hover:-translate-y-0.5 hover:border-[#e3b653] ' + (amount === q ? 'border-[#e3b653] bg-[#e3b653]/15 text-[#e3b653]' : 'border-white/15 text-white/75')}>
          {money(q).replace('COP ', '$')}</button>)}
      </div>
      <p id={idp + '-range'} className={'mt-2 text-xs ' + (valid ? 'text-white/60' : 'text-amber-300')}>
        {es ? 'Desde COP 100.000 hasta COP 100.000.000.' : 'From COP 100,000 up to COP 100,000,000.'}
      </p>
      <fieldset className="mt-5">
        <legend className="text-sm font-medium text-white/90">{es ? '¿A qué plazo?' : 'Which term?'}</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {privateFinancing.terms.map(t => <button type="button" key={t} aria-pressed={term === t}
            onClick={() => { setTerm(t); setAuthChoice(false); }}
            className={'min-h-14 rounded-2xl border px-3 text-center transition-all duration-200 hover:-translate-y-0.5 ' + (term === t ? 'border-[#e3b653] bg-[#e3b653] text-[#171207] shadow-lg shadow-[#e3b653]/20' : 'border-white/20 hover:border-[#e3b653]')}>
            <span className="block text-lg font-bold leading-tight">{t}</span><span className="block text-xs font-medium">{es ? 'meses' : 'months'}</span></button>)}
        </div>
      </fieldset>
      {projection && <div className="mt-6" aria-live="polite">
        <div className="mutuo-pop rounded-2xl border border-[#e3b653]/40 bg-[#e3b653]/10 p-5" key={term}>
          <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-[#e3b653]"><Sparkles size={14} aria-hidden="true" />{es ? 'Tu proyección' : 'Your projection'}</p>
          <p className="mt-2 text-sm text-white/75">{es ? 'Total estimado a recibir' : 'Estimated total to receive'}</p>
          <p className="break-words font-outfit text-4xl font-bold text-[#e3b653]">{money(shownTotal)}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-black/25 p-3"><p className="text-xs text-white/65">{es ? 'Intereses estimados' : 'Estimated interest'}</p><p className="mt-1 break-words text-base font-semibold">{money(shownInterest)}</p></div>
            <div className="rounded-xl bg-black/25 p-3"><p className="text-xs text-white/65">{es ? 'Interés mensual inicial' : 'Initial monthly interest'}</p><p className="mt-1 break-words text-base font-semibold">{money(projection.rows[0].interest)}</p></div>
            <div className="rounded-xl bg-black/25 p-3"><p className="text-xs text-white/65">{es ? 'Plazo' : 'Term'}</p><p className="mt-1 text-base font-semibold">{term} {es ? 'meses' : 'months'}</p></div>
          </div>
        </div>
        <p className="mt-4 flex items-start gap-2 text-sm text-white/80"><CalendarCheck size={18} className="mt-0.5 shrink-0 text-[#e3b653]" aria-hidden="true" /><span>{es
          ? `Tasa del ${formatMonthlyRate(term)} mensual (${formatEffectiveAnnualRate(term)} efectivo anual) sobre saldo pendiente. Recibes intereses cada mes y tu capital vuelve a ti en los meses ${term - 2}, ${term - 1} y ${term}.`
          : `${formatMonthlyRate(term, false)} monthly (${formatEffectiveAnnualRate(term, false)} effective annual) on outstanding principal. You receive interest every month and your principal returns in months ${term - 2}, ${term - 1} and ${term}.`}</span></p>
        <details className="group mt-4 rounded-xl border border-white/15 p-3 transition-colors open:border-[#e3b653]/40">
          <summary className="cursor-pointer text-sm font-semibold text-[#e3b653]">{es ? 'Ver calendario mensual' : 'View monthly schedule'}</summary>
          <div className="mt-3 max-h-80 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-white/65"><tr><th className="p-2">{es ? 'Mes' : 'Month'}</th><th className="p-2">{es ? 'Interés' : 'Interest'}</th><th className="p-2">{es ? 'Capital' : 'Principal'}</th><th className="p-2">{es ? 'Pago' : 'Payment'}</th></tr></thead>
              <tbody>{projection.rows.map(row => <tr key={row.month} className={'border-t border-white/10 ' + (row.principal > 0 ? 'bg-[#e3b653]/5' : '')}><td className="p-2">{row.month}</td><td className="whitespace-nowrap p-2">{money(row.interest)}</td><td className="whitespace-nowrap p-2">{money(row.principal)}</td><td className="whitespace-nowrap p-2">{money(row.payment)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </div>}
      <p className="mt-4 text-xs leading-relaxed text-white/55">{es
        ? 'Proyección ilustrativa sin reinversión, impuestos ni costos, con tres cuotas iguales de capital al final de los últimos meses. Las condiciones completas constan en el contrato, que leerás antes de firmar.'
        : 'Illustration excludes reinvestment, taxes and costs, with three equal principal installments in the final months. Full terms are set out in the contract, which you will read before signing.'}</p>
      {!inPanel && <>
        <button type="button" disabled={!valid || checking} onClick={invest}
          className="mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#e3b653] px-5 text-lg font-bold text-[#171207] transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#e3b653]/25 disabled:opacity-50 disabled:hover:translate-y-0">
          {checking ? <LoaderCircle size={18} className="animate-spin" /> : <ArrowRight size={18} />}
          {es ? 'Quiero invertir' : 'I want to invest'}
        </button>
        {authChoice && <div className="mutuo-rise mt-4 rounded-xl border border-white/20 p-4" role="status">
          <p className="text-sm">{es ? 'Para continuar, inicia sesión o crea tu cuenta. Conservaremos tu simulación.' : 'Sign in or create an account to continue. Your simulation will be preserved.'}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link className="inline-flex min-h-11 items-center rounded-lg bg-[#e3b653] px-4 font-semibold text-[#171207]" href={'/registro?next=' + next}>{es ? 'Crear cuenta' : 'Create account'}</Link>
            <Link className="inline-flex min-h-11 items-center rounded-lg border border-white/25 px-4" href={'/iniciar-sesion?next=' + next}>{es ? 'Ya tengo cuenta' : 'I have an account'}</Link>
          </div>
        </div>}
        {error && <p role="alert" className="mt-3 text-sm text-amber-300">{error}</p>}
      </>}
    </section>
  );
}

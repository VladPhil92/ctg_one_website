'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Calculator, LoaderCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { isValidFinancingAmount, privateFinancing, projectPrivateFinancing, type FinancingTerm } from '@/lib/investment/private-financing';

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
  const amount = /^\d+$/.test(amountText) ? Number(amountText) : NaN;
  const valid = isValidFinancingAmount(amount);
  const projection = projectPrivateFinancing(amount, term);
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
    <section className="rounded-2xl border border-[#e3b653]/25 bg-[#141a20] p-5 text-white sm:p-7" aria-label={es ? 'Simulador de financiamiento' : 'Financing simulator'}>
      <div className="flex items-center gap-3">
        <Calculator className="text-[#e3b653]" size={24} aria-hidden="true" />
        <h3 className="font-outfit text-2xl font-semibold">{es ? 'Simula tu inversión' : 'Simulate your investment'}</h3>
      </div>
      <p className="mt-2 text-sm text-white/70">{es ? 'Explora cuánto recibirías según el capital y el plazo.' : 'Explore estimated receipts by amount and term.'}</p>
      <label htmlFor={inPanel ? 'panel-capital' : 'public-capital'} className="mt-5 block text-sm font-medium">{es ? 'Capital en pesos colombianos' : 'Principal in Colombian pesos'}</label>
      <input id={inPanel ? 'panel-capital' : 'public-capital'} type="text" inputMode="numeric" value={amountText}
        onChange={e => { setAmountText(e.target.value); setAuthChoice(false); setError(''); }}
        aria-invalid={!valid} aria-describedby={inPanel ? 'panel-range' : 'public-range'}
        className="mt-2 min-h-12 w-full rounded-xl border border-white/20 bg-[#0b1015] px-4 text-lg font-semibold focus:border-[#e3b653] focus:outline-none" />
      <p id={inPanel ? 'panel-range' : 'public-range'} className={'mt-1 text-xs ' + (valid ? 'text-white/60' : 'text-amber-300')}>
        {es ? 'Entre COP 100.000 y COP 100.000.000. Sin separadores.' : 'Between COP 100,000 and COP 100,000,000. Digits only.'}
      </p>
      <fieldset className="mt-5">
        <legend className="text-sm font-medium">{es ? 'Plazo' : 'Term'}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {privateFinancing.terms.map(t => <button type="button" key={t} aria-pressed={term === t}
            onClick={() => { setTerm(t); setAuthChoice(false); }}
            className={'min-h-11 rounded-xl border px-4 text-sm font-semibold ' + (term === t ? 'border-[#e3b653] bg-[#e3b653] text-[#171207]' : 'border-white/20 hover:border-[#e3b653]')}>
            {t} {es ? 'meses' : 'months'}</button>)}
        </div>
      </fieldset>
      {projection && <div className="mt-6" aria-live="polite">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-white/5 p-4"><p className="text-xs text-white/70">{es ? 'Intereses estimados' : 'Estimated interest'}</p><p className="mt-1 break-words text-xl font-semibold">{money(projection.totalInterest)}</p></div>
          <div className="rounded-xl border border-[#e3b653]/30 bg-[#e3b653]/10 p-4"><p className="text-xs text-white/70">{es ? 'Total estimado recibido' : 'Estimated total received'}</p><p className="mt-1 break-words text-xl font-semibold text-[#e3b653]">{money(projection.totalReceived)}</p></div>
        </div>
        <p className="mt-4 text-sm text-white/75">{es
          ? `Tasa propuesta del 3% mensual sobre saldo pendiente. Capital devuelto en los meses ${term - 2}, ${term - 1} y ${term}.`
          : `Proposed 3% monthly on outstanding principal. Principal returned in months ${term - 2}, ${term - 1} and ${term}.`}</p>
        <details className="mt-4 rounded-xl border border-white/15 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-[#e3b653]">{es ? 'Ver calendario mensual' : 'View monthly schedule'}</summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-white/65"><tr><th className="p-2">{es ? 'Mes' : 'Month'}</th><th className="p-2">{es ? 'Interés' : 'Interest'}</th><th className="p-2">{es ? 'Capital' : 'Principal'}</th><th className="p-2">{es ? 'Pago' : 'Payment'}</th></tr></thead>
              <tbody>{projection.rows.map(row => <tr key={row.month} className="border-t border-white/10"><td className="p-2">{row.month}</td><td className="whitespace-nowrap p-2">{money(row.interest)}</td><td className="whitespace-nowrap p-2">{money(row.principal)}</td><td className="whitespace-nowrap p-2">{money(row.payment)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </div>}
      <p className="mt-4 text-xs leading-relaxed text-white/60">{es
        ? 'Proyección ilustrativa sin reinversión, impuestos ni costos. Se asumen tres cuotas iguales de capital al final del mes. Existe riesgo de incumplimiento. Tasa y condiciones sujetas a revisión legal y contractual.'
        : 'Illustration excludes reinvestment, taxes and costs. Three equal principal installments are assumed at month end. Default is possible. Rates and terms require legal and contractual review.'}</p>
      {!inPanel && <>
        <button type="button" disabled={!valid || checking} onClick={invest}
          className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e3b653] px-5 font-bold text-[#171207] disabled:opacity-50">
          {checking ? <LoaderCircle size={18} className="animate-spin" /> : <ArrowRight size={18} />}
          {es ? 'Realizar inversión' : 'Start investment'}
        </button>
        {authChoice && <div className="mt-4 rounded-xl border border-white/20 p-4" role="status">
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

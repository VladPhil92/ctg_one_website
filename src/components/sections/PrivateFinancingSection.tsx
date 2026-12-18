'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, CalendarDays, Wallet } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { illustrativeMonthlyAmount, privateFinancing } from '@/lib/investment/private-financing';

export function PrivateFinancingSection() {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const [amount, setAmount] = useState('1000000');
  const [term, setTerm] = useState<number>(12);
  const monthly = amount.trim() === '' ? null : illustrativeMonthlyAmount(Number(amount));
  const money = (value: number) => 'COP ' + value.toLocaleString(es ? 'es-CO' : 'en-US');

  return (
    <section id="financiamiento-privado" aria-labelledby="private-financing-title"
      className="border-y border-white/10 bg-[#0b1015] py-16 text-white sm:py-20">
      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 sm:px-8 lg:grid-cols-2 lg:items-center lg:gap-16 lg:px-12">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#e3b653]">
            {es ? 'Financiamiento privado' : 'Private financing'}
          </p>
          <h2 id="private-financing-title" className="mt-4 font-outfit text-3xl font-semibold leading-tight sm:text-5xl">
            {es ? 'Conoce la propuesta de financiamiento' : 'Explore the financing proposal'}
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/70">
            {es
              ? 'La propuesta contempla una tasa fija del 3 % mensual sobre el capital según las condiciones del contrato. El capital se devuelve durante los tres últimos meses del plazo.'
              : 'The proposal contemplates a fixed 3% monthly rate on capital under the contract terms. Principal is repaid during the final three months of the term.'}
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
              <Wallet size={20} className="text-[#e3b653]" aria-hidden="true" />
              <p className="mt-3 text-xs text-white/65">{es ? 'Capital propuesto' : 'Proposed capital'}</p>
              <p className="mt-1 font-semibold">{es ? 'COP 100.000 – 100.000.000' : 'COP 100,000 – 100,000,000'}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
              <CalendarDays size={20} className="text-[#e3b653]" aria-hidden="true" />
              <p className="mt-3 text-xs text-white/65">{es ? 'Plazos propuestos' : 'Proposed terms'}</p>
              <p className="mt-1 font-semibold">12 · 24 · 36 · 48 · 60 {es ? 'meses' : 'months'}</p>
            </div>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-white/65">
            {es ? 'Equivalencia de la tasa con capitalización mensual · 42,58 % E.A.' : 'Rate equivalent with monthly compounding · 42.58% E.A.'}
          </p>
          <p className="mt-5 text-sm leading-relaxed text-white/65">
            {es
              ? 'El capital permanece comprometido durante el plazo. Existe riesgo de incumplimiento. La tasa, las fechas y las cuotas de devolución deben constar en el contrato.'
              : 'Capital is committed for the term. There is a risk of default. The rate, dates and principal repayments must be specified in the contract.'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#e3b653]/25 bg-[#141a20] p-5 sm:p-7">
          <h3 className="font-outfit text-2xl font-semibold">{es ? 'Simulador informativo' : 'Illustrative calculator'}</h3>
          <label htmlFor="private-capital" className="mt-5 block text-sm font-medium">
            {es ? 'Capital en COP' : 'Capital in COP'}
          </label>
          <input id="private-capital" type="number" inputMode="numeric" min={privateFinancing.minimumCOP}
            max={privateFinancing.maximumCOP} step="1" value={amount}
            onChange={event => setAmount(event.target.value)}
            aria-describedby="private-capital-help" aria-invalid={monthly === null}
            className="mt-2 min-h-12 w-full rounded-xl border border-white/20 bg-[#0b1015] px-4 text-white focus:border-[#e3b653] focus:outline-none" />
          <p id="private-capital-help" className="mt-2 text-xs text-white/65">
            {es ? 'Entre COP 100.000 y COP 100.000.000.' : 'Between COP 100,000 and COP 100,000,000.'}
          </p>
          <fieldset className="mt-5">
            <legend className="text-sm font-medium">{es ? 'Plazo' : 'Term'}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {privateFinancing.terms.map(months => (
                <button key={months} type="button" aria-pressed={term === months} onClick={() => setTerm(months)}
                  className={'min-h-11 rounded-xl border px-3 text-sm font-semibold ' + (term === months
                    ? 'border-[#e3b653] bg-[#e3b653] text-[#171207]'
                    : 'border-white/20 text-white hover:border-[#e3b653]')}>
                  {months} {es ? 'meses' : 'months'}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="mt-6 border-t border-white/10 pt-4" aria-live="polite">
            <p className="text-sm text-white/70">{es ? 'Ejemplo mensual inicial' : 'Initial monthly example'}</p>
            <p className="mt-1 font-outfit text-3xl font-semibold text-[#e3b653]">
              {monthly === null ? '—' : money(monthly)}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-white/65">
              {es
                ? 'Ejemplo para ' + term + ' meses, sobre el capital inicial antes de amortizaciones. No incluye impuestos ni determina pagos futuros.'
                : 'Example for ' + term + ' months, based on initial capital before repayments. Excludes taxes and does not determine future payments.'}
            </p>
          </div>
          <Link href="/contact" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#e3b653]/40 px-4 text-sm font-semibold text-[#e3b653] hover:bg-white/5">
            {es ? 'Consultar condiciones' : 'Ask about terms'} <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

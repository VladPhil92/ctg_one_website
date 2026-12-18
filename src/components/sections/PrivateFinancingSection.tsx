'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, CalendarDays, Wallet } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { effectiveAnnualRate, privateFinancing } from '@/lib/investment/private-financing';

export function PrivateFinancingSection() {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const [term, setTerm] = useState<number>(12);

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
              ? 'Grupo PISÁO Food & Drinks S.A.S. propone financiar su actividad empresarial mediante un contrato de mutuo con interés. Se propone devolver el capital durante los tres últimos meses del plazo.'
              : 'Grupo PISÁO Food & Drinks S.A.S. proposes funding its business activity through an interest-bearing loan agreement. Principal is proposed to be repaid during the final three months.'}
          </p>
          <div className="mt-6 rounded-2xl border border-[#e3b653]/35 bg-[#e3b653]/[0.06] p-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#e3b653]">{es ? 'Interés mensual propuesto' : 'Proposed monthly interest'}</p>
            <p className="mt-1 font-outfit text-4xl font-semibold text-[#e3b653]">{(privateFinancing.monthlyRate * 100).toFixed(0)}%</p>
            <p className="mt-2 text-sm text-white/70">
              {es ? 'Equivalente a ' : 'Equivalent to '}
              {new Intl.NumberFormat(es ? 'es-CO' : 'en-US', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(effectiveAnnualRate(privateFinancing.monthlyRate))}
              {es ? ' efectivo anual. Calculado sobre el saldo de capital pendiente.' : ' effective annually. Calculated on outstanding principal.'}
            </p>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
              <Wallet size={20} className="text-[#e3b653]" aria-hidden="true" />
              <p className="mt-3 text-xs text-white/65">{es ? 'Capital propuesto' : 'Proposed capital'}</p>
              <p className="mt-1 font-semibold">{es ? 'COP 100.000 – 100.000.000' : 'COP 100,000 – 100,000,000'}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
              <CalendarDays size={20} className="text-[#e3b653]" aria-hidden="true" />
              <p className="mt-3 text-xs text-white/65">{es ? 'Plazos propuestos' : 'Proposed terms'}</p>
              <p className="mt-1 font-semibold">12 · 24 · 36 {es ? 'meses' : 'months'}</p>
            </div>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-white/65">
            {es ? 'La tasa propuesta y la disponibilidad dependen de la clasificación legal y del límite vigente para cada operación.' : 'The proposed rate and availability depend on the legal classification and applicable limit for each operation.'}
          </p>
          <p className="mt-5 text-sm leading-relaxed text-white/65">
            {es
              ? 'El capital permanece comprometido durante el plazo. Existe riesgo de incumplimiento. La tasa, las fechas y las cuotas de devolución deben constar en el contrato.'
              : 'Capital is committed for the term. There is a risk of default. The rate, dates and principal repayments must be specified in the contract.'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#e3b653]/25 bg-[#141a20] p-5 sm:p-7">
          <h3 className="font-outfit text-2xl font-semibold">{es ? 'Consulta de plazos' : 'Term information'}</h3>
          <p className="mt-3 text-sm text-white/70">
            {es ? 'Selecciona un plazo para consultar el calendario propuesto.' : 'Select a term to view the proposed schedule.'}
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
            <p className="text-sm text-white/70">{es ? 'Devolución propuesta del capital' : 'Proposed principal repayment'}</p>
            <p className="mt-1 font-outfit text-2xl font-semibold text-[#e3b653]">
              {term - 2}, {term - 1} {es ? 'y' : 'and'} {term}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-white/65">
              {es ? 'Meses de devolución. Las cuotas y fechas se definirán en el contrato. Esta información no habilita depósitos.' : 'Repayment months. Installments and dates will be defined in the agreement. This information does not accept deposits.'}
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

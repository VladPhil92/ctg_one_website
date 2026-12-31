'use client';

import { CalendarDays, Wallet } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { PrivateFinancingSimulator } from '@/components/investment/PrivateFinancingSimulator';
import { formatEffectiveAnnualRate, formatMonthlyRate, privateFinancing } from '@/lib/investment/private-financing';

export function PrivateFinancingSection() {
  const { locale } = useLanguage();
  const es = locale === 'es';

  return (
    <section id="financiamiento-privado" aria-labelledby="private-financing-title"
      className="scroll-mt-28 border-y border-white/10 bg-[#0b1015] py-16 text-white sm:py-20">
      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 sm:px-8 lg:grid-cols-2 lg:items-center lg:gap-16 lg:px-12">
        <div>
          <h2 id="private-financing-title" className="font-outfit text-3xl font-semibold leading-tight sm:text-5xl">
            {es ? 'Financiamiento privado' : 'Private financing'}
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/70">
            {es
              ? 'Grupo PISÁO Food & Drinks S.A.S. propone financiar su fortalecimiento y expansión económica mediante un crédito empresarial formalizado en un contrato de mutuo mercantil con interés. No es un préstamo de consumo ordinario. Se propone devolver el capital durante los tres últimos meses del plazo.'
              : 'Grupo PISÁO Food & Drinks S.A.S. proposes funding its business activity through a business credit for economic strengthening and expansion, formalized as an interest-bearing commercial loan agreement. It is not an ordinary consumer loan. Principal is proposed to be repaid during the final three months.'}
          </p>
          <div className="mt-6 rounded-2xl border border-[#e3b653]/35 bg-[#e3b653]/[0.06] p-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#e3b653]">{es ? 'Interés mensual propuesto' : 'Proposed monthly interest'}</p>
            <ul className="mt-3 grid gap-3 sm:grid-cols-3">
              {privateFinancing.terms.map(term => (
                <li key={term} className="rounded-xl bg-black/20 p-3">
                  <p className="text-xs text-white/65">{es ? `Plazo de ${term} meses` : `${term}-month term`}</p>
                  <p className="mt-1 font-outfit text-3xl font-semibold text-[#e3b653]">{formatMonthlyRate(term, es)}</p>
                  <p className="mt-1 text-xs text-white/65">{formatEffectiveAnnualRate(term, es)} {es ? 'efectivo anual' : 'effective annual'}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-white/70">
              {es ? 'Mensual vencido, calculado sobre el saldo de capital pendiente. A mayor plazo, menor tasa.' : 'Monthly in arrears, calculated on outstanding principal. The longer the term, the lower the rate.'}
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
          <p className="mt-5 rounded-xl border border-white/15 bg-white/[.035] p-4 text-sm leading-relaxed text-slate-200">
            {es
              ? 'El capital permanece comprometido durante el plazo. Existe riesgo de incumplimiento. La tasa, las fechas y las cuotas de devolución deben constar en el contrato.'
              : 'Capital is committed for the term. There is a risk of default. The rate, dates and principal repayments must be specified in the contract.'}
          </p>

        </div>
        <PrivateFinancingSimulator />
      </div>
    </section>
  );
}

'use client';

import { useState } from 'react';
import { InterestRequestForm } from './InterestRequestForm';
import { isFinancingTerm, isValidFinancingAmount, privateFinancing } from '@/lib/investment/private-financing';
import { formatCOP, groupCopDigits, parseAmountDigits } from '@/lib/investment/interest-format';

export function FinancingInterestRequest({ initialAmount, initialTerm }: { initialAmount?: number; initialTerm?: number }) {
  const [amountText, setAmountText] = useState(initialAmount ? groupCopDigits(String(initialAmount)) : '');
  const [term, setTerm] = useState<number>(initialTerm ?? privateFinancing.terms[0]);
  const amount = amountText !== '' ? Number(parseAmountDigits(amountText)) : NaN;
  const valid = isValidFinancingAmount(amount) && isFinancingTerm(term);
  return <section className="mt-5 rounded-2xl border border-white/10 bg-[#101315] p-5 sm:p-6" aria-labelledby="fin-interest-title">
    <h2 id="fin-interest-title" className="font-outfit text-xl font-semibold">Registrar solicitud de financiamiento</h2>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-sm text-white/70">Monto (COP)
        <input inputMode="numeric" value={amountText} onChange={e => setAmountText(groupCopDigits(e.target.value))}
          aria-invalid={!valid && amountText !== ''} placeholder="10'000.000"
          className="mt-1 min-h-11 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 text-white focus:border-[#e3b653] focus:outline-none" />
      </label>
      <label className="text-sm text-white/70">Plazo
        <select value={term} onChange={e => setTerm(Number(e.target.value))} className="mt-1 min-h-11 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 text-white">
          {privateFinancing.terms.map(t => <option key={t} value={t}>{t} meses</option>)}
        </select>
      </label>
    </div>
    <p className={`mt-2 text-xs ${valid || amountText === '' ? 'text-white/60' : 'text-amber-200'}`}>
      Entre {formatCOP(privateFinancing.minimumCOP)} y {formatCOP(privateFinancing.maximumCOP)}. Sujeto a revisión jurídica y contractual.
    </p>
    <InterestRequestForm modality="financiamiento" label="Registrar solicitud" disabled={!valid} selection={{ amount, term }} />
  </section>;
}

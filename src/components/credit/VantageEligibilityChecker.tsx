'use client';

import { useId, useMemo, useState } from 'react';
import { CheckCircle2, CircleAlert, MessageCircle } from 'lucide-react';

import {
  VANTAGE_LEGAL_NOTICE,
  buildVantageWhatsappUrl,
  entitiesFor,
  evaluateVantageEligibility,
  type VantageEligibilityInput,
  type VantageProfile,
} from '@/lib/credit/vantage-credit';

type YesNo = boolean | null;

function YesNoField({ legend, value, onChange }: { legend: string; value: YesNo; onChange: (next: boolean) => void }) {
  const name = useId();
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-medium text-white/85">{legend}</legend>
      <div className="mt-2 flex gap-3">
        {[{ label: 'Sí', v: true }, { label: 'No', v: false }].map((opt) => (
          <label key={opt.label} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm ${value === opt.v ? 'border-[#e3b653] bg-[#e3b653]/10 text-[#e3b653]' : 'border-white/15 text-white/75'}`}>
            <input type="radio" name={name} checked={value === opt.v} onChange={() => onChange(opt.v)} className="accent-[#e3b653]" />
            {opt.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Verificador preliminar. No guarda ni envía datos: solo orienta y arma un
 * mensaje de WhatsApp. La solicitud formal y el estudio los procesa CTG One.
 */
export function VantageEligibilityChecker() {
  const [input, setInput] = useState<VantageEligibilityInput>({
    profile: null,
    entity: '',
    appointedByContest: null,
    hasGarnishments: null,
    hasOtherCredits: null,
  });
  const result = useMemo(() => evaluateVantageEligibility(input), [input]);
  const entityId = useId();

  const setProfile = (profile: VantageProfile) => setInput({ ...input, profile, entity: '', appointedByContest: null });

  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 sm:p-7">
      <h3 className="font-outfit text-xl font-semibold text-white">Verifica si cumples los requisitos</h3>
      <p className="mt-1 text-sm text-white/65">Es una orientación previa. No guardamos estas respuestas y no equivale a una aprobación.</p>

      <fieldset className="mt-5">
        <legend className="text-sm font-medium text-white/85">Soy…</legend>
        <div className="mt-2 flex flex-wrap gap-3">
          {([['pensionado', 'Pensionado'], ['docente', 'Docente del sector público']] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={input.profile === value} onClick={() => setProfile(value)}
              className={`min-h-11 rounded-xl border px-4 text-sm font-medium ${input.profile === value ? 'border-[#e3b653] bg-[#e3b653]/10 text-[#e3b653]' : 'border-white/15 text-white/75 hover:border-white/30'}`}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      {input.profile ? (
        <div className="mt-4">
          <label htmlFor={entityId} className="text-sm font-medium text-white/85">
            {input.profile === 'pensionado' ? 'Entidad que paga mi pensión' : 'Secretaría de educación a la que estoy vinculado'}
          </label>
          <select id={entityId} value={input.entity} onChange={(e) => setInput({ ...input, entity: e.target.value })}
            className="mt-2 block min-h-11 w-full rounded-xl border border-white/15 bg-[#0b1015] px-3 text-sm text-white">
            <option value="">Selecciona…</option>
            {entitiesFor(input.profile).map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <p className="mt-1 text-xs text-white/55">¿No ves tu entidad? Escríbenos por WhatsApp para verificarla.</p>
        </div>
      ) : null}

      {input.profile === 'docente' ? (
        <YesNoField legend="¿Fuiste nombrado por concurso?" value={input.appointedByContest} onChange={(v) => setInput({ ...input, appointedByContest: v })} />
      ) : null}
      {input.profile ? (
        <>
          <YesNoField legend="¿Tienes embargos?" value={input.hasGarnishments} onChange={(v) => setInput({ ...input, hasGarnishments: v })} />
          <YesNoField legend="¿Tienes créditos con otras entidades?" value={input.hasOtherCredits} onChange={(v) => setInput({ ...input, hasOtherCredits: v })} />
        </>
      ) : null}

      <div role="status" aria-live="polite" className="mt-5">
        {result.status === 'preliminary_eligible' ? (
          <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.06] p-4">
            <p className="flex items-center gap-2 font-semibold text-emerald-300"><CheckCircle2 size={18} aria-hidden="true" /> Cumples los requisitos declarados</p>
            <p className="mt-2 text-sm text-white/75">{result.reasons[0]}</p>
            {result.portfolioPurchase ? <p className="mt-2 text-sm text-white/75">Como tienes créditos con otras entidades, puedes consultar la <strong>compra de cartera</strong> durante el estudio.</p> : null}
            <a href={buildVantageWhatsappUrl(input)} target="_blank" rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#25d366] px-5 text-sm font-semibold text-[#052e16]">
              <MessageCircle size={18} aria-hidden="true" /> Solicitar mi estudio por WhatsApp
            </a>
          </div>
        ) : result.status === 'not_eligible' ? (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-400/[0.06] p-4">
            <p className="flex items-center gap-2 font-semibold text-amber-300"><CircleAlert size={18} aria-hidden="true" /> Por ahora no cumples los requisitos</p>
            <ul className="mt-2 list-disc pl-5 text-sm text-white/75">{result.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        ) : (
          <p className="text-sm text-white/55">{result.reasons[0]}</p>
        )}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-white/55">{VANTAGE_LEGAL_NOTICE}</p>
    </div>
  );
}

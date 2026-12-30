'use client';

import Image from 'next/image';
import { useId, useState } from 'react';
import { ArrowUpRight, CheckCircle2, CircleAlert, GraduationCap, LockKeyhole, MessageCircle, Users } from 'lucide-react';
import {
  VANTAGE_LEGAL_NOTICE,
  VANTAGE_REQUIREMENTS,
  VANTAGE_WHATSAPP_E164,
  buildVantageWhatsappUrl,
  entitiesFor,
  evaluateVantageEligibility,
  type VantageEligibilityInput,
  VANTAGE_EXCLUSION_NOTICE,
} from '@/lib/credit/vantage-credit';
import styles from './Vantage.module.css';

const profiles = [
  { value: 'pensionado', label: 'Pensionado', file: 'mesada', icon: Users },
  { value: 'docente', label: 'Docente del sector público', file: 'maestra', icon: GraduationCap },
] as const;

const initial: VantageEligibilityInput = {
  profile: null, entity: '', appointedByContest: null, hasGarnishments: null, hasOtherCredits: null,
};

function Question({ legend, value, onChange }: {
  legend: string; value: boolean | null; onChange: (next: boolean) => void;
}) {
  const name = useId();
  return (
    <fieldset className="mt-5 min-w-0">
      <legend className="text-base font-medium text-white">{legend}</legend>
      <div className="mt-2 flex gap-3">
        {[true, false].map((answer) => (
          <label key={String(answer)} className={styles.answer}>
            <input type="radio" name={name} checked={value === answer} onChange={() => onChange(answer)} />
            {answer ? 'Sí' : 'No'}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function VantageEligibilityChecker() {
  const [input, setInput] = useState(initial);
  const result = evaluateVantageEligibility(input);
  const entityId = useId();
  const teacher = input.profile === 'docente';
  const questions = [input.profile, input.entity, input.hasGarnishments, input.hasOtherCredits];
  if (teacher) questions.push(input.appointedByContest);
  const answered = questions.filter((answer) => answer !== null && answer !== '').length;

  return (
    <div id="verificar" className={styles.checker}>
      <div>
        <p className={styles.kicker}>Verificación preliminar</p>
        <h2 className={styles.subtitle}>¿Cuál es tu perfil?</h2>
        <p className="text-base text-slate-300">Elige una opción para consultar los requisitos y revisar si puedes solicitar el estudio.</p>
        <p className="mt-4 flex items-start gap-2 text-sm text-slate-300">
          <LockKeyhole size={17} aria-hidden="true" className="mt-1 shrink-0 text-emerald-200" />
          Tus respuestas no se guardan. El resultado es orientativo y no equivale a una aprobación.
        </p>
        <p role="note" className="mt-4 rounded-xl border border-[#f1cb81]/40 bg-[#f1cb81]/[.07] p-3 text-sm font-semibold text-[#f1cb81]">{VANTAGE_EXCLUSION_NOTICE}</p>
        {input.profile && (
          <div key={input.profile} className={styles.reveal}>
            <h3 className="mb-3 mt-6 text-lg font-semibold">Requisitos para {teacher ? 'docentes' : 'pensionados'}</h3>
            <ul className="space-y-3 text-sm leading-relaxed text-slate-300">
              {VANTAGE_REQUIREMENTS[input.profile].map((item) => (
                <li key={item} className="flex gap-2"><CheckCircle2 size={16} aria-hidden="true" className="mt-1 shrink-0 text-[#f1cb81]" />{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="min-w-0">
        <fieldset>
          <legend className="sr-only">Elige tu perfil</legend>
          <div className={styles.options}>
            {profiles.map(({ value, label, file, icon: Icon }) => (
              <button key={value} type="button" aria-pressed={input.profile === value} className={styles.profile}
                onClick={() => { if (input.profile !== value) setInput({ ...initial, profile: value }); }}>
                <Image src={`/images/credito-vantage/${file}.webp`} fill sizes="(max-width: 760px) 50vw, 360px" alt="" />
                <Icon size={24} aria-hidden="true" />
                <span>{label} {input.profile === value ? <CheckCircle2 aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <p role="note" className="mt-4 rounded-xl border border-[#f1cb81]/40 bg-[#f1cb81]/[.07] p-3 text-sm font-semibold text-[#f1cb81]">{VANTAGE_EXCLUSION_NOTICE}</p>
        {input.profile && (
          <div key={input.profile} className={styles.reveal}>
            <div className="my-5 flex items-center gap-4 text-sm text-slate-300">
              <progress className={styles.progress} value={answered} max={questions.length} aria-label="Respuestas completadas" />
              <span className="shrink-0">{answered} de {questions.length}</span>
            </div>
            <label htmlFor={entityId} className="font-medium text-white">{teacher ? 'Secretaría de Educación' : 'Entidad que paga tu pensión'}</label>
            <select id={entityId} value={input.entity} onChange={(e) => setInput({ ...input, entity: e.target.value })}
              className="mt-2 block min-h-12 w-full rounded-xl border border-white/30 bg-[#0c1b22] px-3 text-base text-white">
              <option value="">Selecciona tu entidad</option>
              {entitiesFor(input.profile).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <a className="mt-2 inline-block text-sm text-emerald-200 underline underline-offset-4" href={`https://wa.me/${VANTAGE_WHATSAPP_E164}`} target="_blank" rel="noopener noreferrer">
              ¿No aparece? Verifica tu entidad por WhatsApp
            </a>
            {teacher && <Question legend="¿Fuiste nombrado por concurso?" value={input.appointedByContest} onChange={(v) => setInput({ ...input, appointedByContest: v })} />}
            <Question legend="¿Tienes embargos o un proceso de insolvencia activo?" value={input.hasGarnishments} onChange={(v) => setInput({ ...input, hasGarnishments: v })} />
            <Question legend="¿Tienes créditos con otras entidades?" value={input.hasOtherCredits} onChange={(v) => setInput({ ...input, hasOtherCredits: v })} />
          </div>
        )}
        <div aria-live="polite" aria-atomic="true" className="mt-5 empty:hidden">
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
          ) : input.profile ? (
            <p className="text-sm text-slate-300">{result.reasons[0]}</p>
          ) : null}
        </div>
        {input.profile && <p className="mt-4 text-xs leading-relaxed text-slate-300">{VANTAGE_LEGAL_NOTICE}</p>}
      </div>
    </div>
  );
}

import Link from 'next/link';
import { Banknote, GraduationCap, Handshake, Landmark, MessageCircle, ShieldCheck, Users } from 'lucide-react';

import {
  VANTAGE_EDUCATION_SECRETARIATS,
  VANTAGE_LEGAL_NOTICE,
  VANTAGE_MAX_AMOUNT_COP,
  VANTAGE_PENSION_PAYERS,
  VANTAGE_WHATSAPP_DISPLAY,
  VANTAGE_WHATSAPP_E164,
  formatCop,
} from '@/lib/credit/vantage-credit';
import { VantageCreditCarousel, type VantageSlide } from './VantageCreditCarousel';

const SLIDES: readonly VantageSlide[] = [
  { file: 'pensionados', label: 'Libranza para pensionados', alt: 'Libranza para pensionados: ahora te toca disfrutar. Sin codeudor, descuento directo de tu mesada y requisitos mínimos.' },
  { file: 'docentes', label: 'Libranza para docentes', alt: 'Libranza para docentes: hoy es tu turno. Tasas especiales, asesoría personal y acompañamiento; pagas por descuento de nómina.' },
  { file: 'ampliacion', label: 'Ampliación de libranza', alt: 'Ampliación de libranza: consulta cuánto podrías ampliar tu crédito según tu capacidad de pago. Los porcentajes de aumento de la mesada en 2027 son una proyección.' },
  { file: 'convenios', label: 'Convenios activos', alt: 'Convenios activos con pagadurías de pensionados y secretarías de educación.' },
];

const BENEFITS = [
  { icon: Banknote, title: `Hasta ${formatCop(VANTAGE_MAX_AMOUNT_COP)}`, text: 'Según estudio de crédito y tu capacidad de pago.' },
  { icon: Users, title: 'Sin codeudor', text: 'Descuento directo de tu mesada o nómina.' },
  { icon: Handshake, title: 'Compra de cartera', text: 'Si tienes créditos con otras entidades, consúltala.' },
] as const;

export function VantageCreditSection() {
  return (
    <section id="credito-vantage" aria-labelledby="vantage-credit-title" className="relative overflow-hidden border-y border-white/10 bg-[#0b1015] py-16 text-white sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,rgba(227,182,83,.12),transparent_65%)]" />
      <div className="relative mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-12">
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_.9fr] lg:gap-16">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#e3b653]"><Landmark size={14} aria-hidden="true" /> Crédito Vantage · Libranza</p>
            <h2 id="vantage-credit-title" className="mt-3 font-outfit text-3xl font-semibold leading-tight sm:text-5xl">Crédito por libranza para <span className="text-[#e3b653]">pensionados</span> y <span className="text-[#e3b653]">docentes</span></h2>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-white/75">
              Solicita tu estudio de crédito con CTG One, en convenio con Vantage Libranza Plus, que aporta el capital y cobra por libranza. Para pensionados de las pagadurías con convenio y docentes del sector público nombrados por concurso, sin embargos.
            </p>

            <ul className="mt-8 grid gap-3 sm:grid-cols-3">
              {BENEFITS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:block">
                  <Icon size={20} className="mt-0.5 shrink-0 text-[#e3b653]" aria-hidden="true" />
                  <div className="sm:mt-3">
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-white/65">{text}</p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/dashboard/creditos" className="inline-flex min-h-12 items-center rounded-xl bg-[#d6ae56] px-6 text-sm font-semibold text-black transition hover:-translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Solicitar mi estudio</Link>
              <Link href="/credito-vantage" className="inline-flex min-h-12 items-center rounded-xl border border-white/25 px-6 text-sm font-semibold text-white transition hover:border-white/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Requisitos y convenios</Link>
              <a href={`https://wa.me/${VANTAGE_WHATSAPP_E164}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-[#7ee2a8] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"><MessageCircle size={18} aria-hidden="true" /> WhatsApp {VANTAGE_WHATSAPP_DISPLAY}</a>
            </div>
          </div>

          <VantageCreditCarousel slides={SLIDES} />
        </div>

        <div className="mt-14 rounded-3xl border border-white/10 bg-white/[0.025] p-6 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="font-outfit text-2xl font-semibold">Convenios activos</h3>
              <p className="mt-1 text-sm text-white/65">Busca la entidad que paga tu pensión o tu nómina.</p>
            </div>
            <p className="flex items-center gap-2 text-xs text-white/60"><ShieldCheck size={14} className="text-[#e3b653]" aria-hidden="true" /> ¿No ves la tuya? Escríbenos y la verificamos.</p>
          </div>
          <div className="mt-6 grid gap-8 lg:grid-cols-2">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-[#e3b653]"><Users size={16} aria-hidden="true" /> Pagadurías de pensionados</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {VANTAGE_PENSION_PAYERS.map((name) => <li key={name} className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs text-white/80">{name}</li>)}
              </ul>
            </div>
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-[#e3b653]"><GraduationCap size={16} aria-hidden="true" /> Secretarías de Educación</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {VANTAGE_EDUCATION_SECRETARIATS.map((name) => <li key={name} className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs text-white/80">{name}</li>)}
              </ul>
            </div>
          </div>
        </div>

        <p className="mt-6 max-w-4xl text-xs leading-relaxed text-white/55">
          {VANTAGE_LEGAL_NOTICE} Los porcentajes de ampliación de mesada para 2027 que aparecen en el material son proyecciones, no una garantía.
        </p>
      </div>
    </section>
  );
}

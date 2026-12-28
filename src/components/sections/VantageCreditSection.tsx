import Link from 'next/link';
import { Landmark } from 'lucide-react';
import { VANTAGE_LEGAL_NOTICE, VANTAGE_MAX_AMOUNT_COP, formatCop } from '@/lib/credit/vantage-credit';

export function VantageCreditSection() {
  return (
    <section id="credito-vantage" aria-labelledby="vantage-credit-title" className="border-y border-white/10 bg-[#0b1015] py-16 text-white sm:py-20">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-12">
        <div className="max-w-3xl">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#e3b653]"><Landmark size={14} aria-hidden="true" /> Crédito Vantage · Libranza</p>
          <h2 id="vantage-credit-title" className="mt-3 font-outfit text-3xl font-semibold leading-tight sm:text-5xl">Crédito por libranza para pensionados y docentes</h2>
          <p className="mt-4 text-base leading-relaxed text-white/70">
            Solicita un estudio de crédito de hasta {formatCop(VANTAGE_MAX_AMOUNT_COP)}, según tu capacidad de pago. Pagas con descuento directo de tu mesada o nómina. Si ya tienes créditos con otras entidades, consulta la compra de cartera.
          </p>
          <p className="mt-3 text-sm text-white/65">Para pensionados de las pagadurías con convenio y docentes del sector público nombrados por concurso, sin embargos.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/credito-vantage" className="inline-flex min-h-11 items-center rounded-xl bg-[#d6ae56] px-5 text-sm font-semibold text-black hover:-translate-y-px">Ver requisitos y convenios</Link>
            <Link href="/dashboard/creditos" className="inline-flex min-h-11 items-center rounded-xl border border-white/20 px-5 text-sm font-semibold text-white hover:border-white/40">Solicitar desde mi cuenta</Link>
          </div>
          <p className="mt-5 text-xs leading-relaxed text-white/55">{VANTAGE_LEGAL_NOTICE}</p>
        </div>
      </div>
    </section>
  );
}

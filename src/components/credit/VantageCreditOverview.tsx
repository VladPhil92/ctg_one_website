import Link from 'next/link';
import { ArrowRight, BadgeCheck, Banknote, ChevronDown, Handshake, Images } from 'lucide-react';
import { VANTAGE_EXCLUSION_NOTICE, VANTAGE_LEGAL_NOTICE, VANTAGE_MAX_AMOUNT_COP, VANTAGE_PARTNER_NAME, formatCop } from '@/lib/credit/vantage-credit';
import { VantageCreditCarousel, type VantageSlide } from '@/components/sections/VantageCreditCarousel';
import { VantageDirectory } from './VantageDirectory';
import styles from './Vantage.module.css';

const SLIDES: readonly VantageSlide[] = [
  { file: 'pensionados', label: 'Libranza para pensionados', alt: 'Libranza para pensionados: ahora te toca disfrutar. Sin codeudor, descuento directo de tu mesada y requisitos mínimos.' },
  { file: 'docentes', label: 'Libranza para docentes', alt: 'Libranza para docentes: hoy es tu turno. Tasas especiales, asesoría personal y acompañamiento; pagas por descuento de nómina.' },
  { file: 'ampliacion', label: 'Ampliación de libranza', alt: 'Ampliación de libranza: consulta cuánto podrías ampliar tu crédito según tu capacidad de pago. Los porcentajes de aumento de la mesada en 2027 son una proyección.' },
  { file: 'convenios', label: 'Convenios activos', alt: 'Convenios activos con pagadurías de pensionados y secretarías de educación.' },
];

const steps = [
  { icon: BadgeCheck, title: 'Estudio de crédito', text: 'CTG One Technology revisa tu capacidad de pago y los requisitos de tu convenio con autorización de Vantage.' },
  { icon: Banknote, title: 'Pago por libranza', text: `${VANTAGE_PARTNER_NAME} otorga el crédito y cobra las cuotas mediante descuentos de tu mesada o nómina.` },
  { icon: Handshake, title: 'Compra de cartera', text: 'Si tienes créditos con otras entidades, pregunta si puedes incluirlos. Depende del estudio y del convenio vigente.' },
];

export function VantageCreditOverview({ showPieces = true, home = false }: { showPieces?: boolean; home?: boolean }) {
  return (
    <div className="space-y-8 text-white">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className={styles.subtitle}>¿Cómo funciona la libranza?</h2>
        {showPieces ? (
          <Link href="/dashboard/creditos" className={styles.secondary}>Ir a mis créditos <ArrowRight size={18} aria-hidden="true" /></Link>
        ) : (
          <p className="text-[#f1cb81]">Hasta {formatCop(VANTAGE_MAX_AMOUNT_COP)} COP según estudio</p>
        )}
      </div>
      <p role="note" className="rounded-2xl border border-[#f1cb81]/40 bg-[#f1cb81]/[.07] p-4 text-[.96rem] font-semibold leading-relaxed text-[#f1cb81]">{VANTAGE_EXCLUSION_NOTICE}</p>
      <div className="grid gap-7 md:grid-cols-3">
        {steps.map(({ icon: Icon, title, text }) => (
          <div key={title} className="border-t border-white/15 pt-5">
            <Icon className="mb-4 text-[#f1cb81]" strokeWidth={1.5} size={32} aria-hidden="true" />
            <h3 className="text-xl font-semibold">{title}</h3>
            <p className="mt-2 text-[.96rem] leading-relaxed text-slate-300">{text}</p>
          </div>
        ))}
      </div>
      {home && <Link href="/credito-vantage#verificar" className="inline-flex min-h-11 items-center gap-2 font-semibold text-[#f1cb81]">Verificar los requisitos de mi perfil <ArrowRight size={18} aria-hidden="true" /></Link>}
      <VantageDirectory />
      {showPieces && (
        <details className={styles.gallery}>
          <summary><Images aria-hidden="true" size={22} /> Guías de Crédito Vantage <ChevronDown aria-hidden="true" className="ml-auto" /></summary>
          <p className="mb-5 text-sm text-slate-300">Los porcentajes de aumento de la mesada para 2027 son proyecciones y no una garantía.</p>
          <VantageCreditCarousel slides={SLIDES} />
        </details>
      )}
      <p className="text-sm leading-relaxed text-slate-400">{VANTAGE_LEGAL_NOTICE}</p>
    </div>
  );
}

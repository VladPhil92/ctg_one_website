import Image from 'next/image';
import { BadgeCheck, Handshake, ShieldCheck } from 'lucide-react';

import {
  VANTAGE_EDUCATION_SECRETARIATS,
  VANTAGE_LEGAL_NOTICE,
  VANTAGE_MAX_AMOUNT_COP,
  VANTAGE_PARTNER_NAME,
  VANTAGE_PENSION_PAYERS,
  VANTAGE_REQUIREMENTS,
  VANTAGE_WHATSAPP_DISPLAY,
  formatCop,
} from '@/lib/credit/vantage-credit';

/** Contenido informativo compartido por la página pública y el dashboard. */
export function VantageCreditOverview({ showPieces = true }: { showPieces?: boolean }) {
  return (
    <div className="space-y-8 text-white">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#e3b653]/35 bg-[#e3b653]/[0.06] p-5">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#e3b653]">Monto</p>
          <p className="mt-1 font-outfit text-3xl font-semibold text-[#e3b653]">Hasta {formatCop(VANTAGE_MAX_AMOUNT_COP)}</p>
          <p className="mt-2 text-xs text-white/65">Según estudio de crédito.</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <Handshake size={20} className="text-[#e3b653]" aria-hidden="true" />
          <p className="mt-3 font-semibold">En convenio con {VANTAGE_PARTNER_NAME}</p>
          <p className="mt-1 text-xs text-white/65">Vantage aporta el capital y cobra por libranza.</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <BadgeCheck size={20} className="text-[#e3b653]" aria-hidden="true" />
          <p className="mt-3 font-semibold">Estudio por CTG One</p>
          <p className="mt-1 text-xs text-white/65">CTG One Technology promueve el crédito y procesa el estudio con código autorizado por Vantage.</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {(['pensionado', 'docente'] as const).map((profile) => (
          <section key={profile} className="rounded-2xl border border-white/10 bg-white/[0.025] p-5" aria-labelledby={`req-${profile}`}>
            <h3 id={`req-${profile}`} className="font-outfit text-lg font-semibold">
              {profile === 'pensionado' ? 'Libranza para pensionados' : 'Libranza para docentes'}
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-white/75">
              {VANTAGE_REQUIREMENTS[profile].map((r) => (
                <li key={r} className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-[#e3b653]" aria-hidden="true" />{r}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-5" aria-labelledby="vantage-portfolio">
        <h3 id="vantage-portfolio" className="font-outfit text-lg font-semibold">Compra de cartera</h3>
        <p className="mt-2 text-sm text-white/75">Si ya tienes créditos con otras entidades, puedes consultar la compra de cartera durante el estudio de crédito. Su viabilidad la define el estudio y el convenio vigente.</p>
      </section>

      <section aria-labelledby="vantage-convenios">
        <h3 id="vantage-convenios" className="font-outfit text-lg font-semibold">Convenios activos</h3>
        <div className="mt-3 grid gap-6 sm:grid-cols-2">
          <div>
            <p className="text-sm font-semibold text-[#e3b653]">Pagadurías de pensionados</p>
            <ul className="mt-2 grid gap-1 text-sm text-white/75">{VANTAGE_PENSION_PAYERS.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#e3b653]">Secretarías de Educación</p>
            <ul className="mt-2 grid grid-cols-2 gap-1 text-sm text-white/75">{VANTAGE_EDUCATION_SECRETARIATS.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        </div>
        <p className="mt-3 text-xs text-white/55">¿Tu entidad no aparece? Escríbenos al WhatsApp {VANTAGE_WHATSAPP_DISPLAY} para verificarla.</p>
      </section>

      {showPieces ? (
        <section aria-labelledby="vantage-pieces" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <h3 id="vantage-pieces" className="sr-only">Material informativo</h3>
          {[
            ['pensionados', 'Libranza para pensionados: ahora te toca disfrutar'],
            ['docentes', 'Libranza para docentes: hoy es tu turno'],
            ['ampliacion', 'Ampliación de libranza: ¿aumenta tu mesada? Proyección 2027, no garantizada'],
            ['convenios', 'Convenios activos de Crédito Vantage'],
          ].map(([file, alt]) => (
            <Image key={file} src={`/images/credito-vantage/${file}.webp`} alt={alt} width={960} height={1200} sizes="(min-width:1024px) 25vw, (min-width:640px) 50vw, 100vw" className="h-auto w-full rounded-2xl border border-white/10" />
          ))}
        </section>
      ) : null}

      <p className="text-xs leading-relaxed text-white/55">
        {VANTAGE_LEGAL_NOTICE} Los porcentajes de ampliación de mesada para 2027 mostrados en el material son proyecciones y no una garantía.
      </p>
    </div>
  );
}

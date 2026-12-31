import Link from 'next/link';
import { InterestUpdatesLink } from './InterestUpdatesLink';
import { investmentIllustrations } from './InvestmentIllustrations';
import { Beer, Building2, CalendarDays, ChartNoAxesCombined, ArrowRight } from 'lucide-react';

export const investmentRoutes = [
  { id: 'acciones', title: 'Participación en utilidades', description: 'Participa en las utilidades de restaurantes, bares, hoteles, hostales y empresas digitales.', action: 'Explorar participaciones', icon: ChartNoAxesCombined },
  { id: 'franquicias', title: 'Franquicias', description: 'Explora las franquicias de PISÁO y CTG Craft Beer Pub.', action: 'Ver franquicias', icon: Building2 },
  { id: 'financiamiento', title: 'Financiamiento privado', description: 'Interés propuesto mensual: 3% a 12 meses, 2,6% a 24 y 2,3% a 36. Consulta los plazos y las condiciones aplicables.', action: 'Consultar opciones', icon: CalendarDays },
  { id: 'lotes', title: 'Lotes CTG Craft Beer', description: 'Consulta los lotes de producción y sus condiciones de participación.', action: 'Ver lotes', icon: Beer },
] as const;

export function InvestmentRoutes() {
  return (
    <section aria-labelledby="opportunities-title">
      <h2 id="opportunities-title" className="font-outfit text-2xl font-semibold tracking-tight">Oportunidades de inversión</h2>
      <p className="mt-1 text-sm text-white/65">Elige una modalidad para conocer sus condiciones.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {investmentRoutes.map(({ id, title, description, action, icon: Icon }) => {
          const Illustration = investmentIllustrations[id];
          return (
            <Link data-dash-card data-dash-interactive data-area={({ acciones: 'invest', franquicias: 'rewards', financiamiento: 'money', lotes: 'learn' } as Record<string, string>)[id]} key={id} href={id === 'lotes' ? '/inversion/lotes' : `/dashboard/invertir/${id}`}
              className="inv-card group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#101315] transition duration-300 hover:-translate-y-1 hover:border-[#e3b653]/60 hover:shadow-[0_18px_40px_-18px_rgba(227,182,83,0.45)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3b653] active:translate-y-0">
              <div className="inv-art relative h-32 w-full border-b border-white/5 bg-gradient-to-b from-[#16130b] to-[#101315] sm:h-36">
                <Illustration />
                <span data-dash-icon className="absolute left-4 top-3 grid h-10 w-10 place-items-center rounded-xl border border-[#e3b653]/30 bg-[#080a0c]/80 text-[#e3b653] backdrop-blur transition group-hover:scale-110 group-hover:bg-[#e3b653] group-hover:text-[#171207]"><Icon size={20} aria-hidden="true" /></span>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <h3 className="font-outfit text-lg font-semibold">{title}</h3>
                <p className="mt-1 flex-1 text-sm leading-6 text-white/65">{description}</p>
                <span className="mt-4 inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[#e3b653]/40 bg-gradient-to-r from-[#e3b653]/15 to-[#e3b653]/5 px-4 text-sm font-semibold text-[#e3b653] transition group-hover:border-[#e3b653] group-hover:bg-[#e3b653] group-hover:text-[#171207] group-focus-visible:bg-[#e3b653] group-focus-visible:text-[#171207]">
                  {action} <ArrowRight size={16} aria-hidden="true" className="transition-transform duration-300 group-hover:translate-x-1" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
      <InterestUpdatesLink />
    </section>
  );
}

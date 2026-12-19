import Link from 'next/link';
import { Beer, Building2, CalendarDays, ChartNoAxesCombined, ArrowRight } from 'lucide-react';

export const investmentRoutes = [
  { id: 'acciones', title: 'Acciones de negocios', description: 'Conoce las participaciones de restaurantes, bares, hoteles, hostales y empresas digitales.', action: 'Explorar acciones', icon: ChartNoAxesCombined },
  { id: 'franquicias', title: 'Franquicias', description: 'Explora las franquicias de PISÁO y CTG Craft Beer Pub.', action: 'Ver franquicias', icon: Building2 },
  { id: 'financiamiento', title: 'Financiamiento privado', description: 'Interés propuesto del 3% mensual. Consulta los plazos y las condiciones aplicables.', action: 'Consultar opciones', icon: CalendarDays },
  { id: 'lotes', title: 'Lotes CTG Craft Beer', description: 'Consulta los lotes de producción y sus condiciones de participación.', action: 'Ver lotes', icon: Beer },
] as const;

export function InvestmentRoutes() {
  return (
    <section aria-labelledby="opportunities-title">
      <h2 id="opportunities-title" className="font-outfit text-2xl font-semibold tracking-tight">Oportunidades de inversión</h2>
      <p className="mt-1 text-sm text-white/65">Elige una modalidad para conocer sus condiciones.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {investmentRoutes.map(({ id, title, description, action, icon: Icon }) => (
          <Link data-dash-card data-dash-interactive key={id} href={id === 'lotes' ? '/inversion/lotes' : `/dashboard/invertir/${id}`}
            className="group flex items-start gap-4 rounded-2xl border border-white/10 bg-[#101315] p-5 transition hover:border-[#e3b653]/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e3b653]">
            <span data-dash-icon className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#e3b653]/10 text-[#e3b653]"><Icon size={22} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <h3 className="font-outfit text-lg font-semibold">{title}</h3>
              <p className="mt-1 text-sm leading-6 text-white/65">{description}</p>
              <span className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#e3b653]">{action} <ArrowRight size={16} aria-hidden="true" /></span>
            </div>
          </Link>
        ))}
      </div>
      <Link href="/dashboard/invertir/solicitudes" prefetch={false} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]">Mis solicitudes de inversión <ArrowRight size={16} aria-hidden="true" /></Link>
    </section>
  );
}

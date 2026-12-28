import Link from 'next/link';
import { BarChart3, HandCoins, Landmark, ShieldCheck, WalletCards } from 'lucide-react';

// Atajos de presentación hacia rutas existentes; no leen ni modifican datos.
const ACTIONS = [
  { href: '/dashboard/depositos', title: 'Agregar fondos', hint: 'Recarga tu saldo', area: 'money', icon: WalletCards },
  { href: '/dashboard/creditos', title: 'Créditos', hint: 'Libranza con Vantage', area: 'money', icon: HandCoins },
  { href: '/dashboard/invertir', title: 'Invertir', hint: 'Mira las oportunidades', area: 'invest', icon: Landmark },
  { href: '/dashboard/portafolio', title: 'Mi portafolio', hint: 'Revisa tus participaciones', area: 'portfolio', icon: BarChart3 },
  { href: '/dashboard/kyc', title: 'Mi identidad', hint: 'Verifica tu cuenta', area: 'identity', icon: ShieldCheck },
] as const;

export function DashboardQuickActions() {
  return (
    <section aria-labelledby="quick-actions-title">
      <h2 id="quick-actions-title" className="font-outfit text-lg font-semibold">¿Qué quieres hacer hoy?</h2>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {ACTIONS.map(({ href, title, hint, area, icon: Icon }) => (
          <li key={href} className="min-w-0">
            <Link data-dash-card data-dash-interactive data-dash-quick data-area={area} href={href} prefetch={false}
              className="flex h-full min-h-[76px] items-center gap-3 rounded-2xl border border-white/10 bg-[#101315] p-3 sm:p-4">
              <span data-dash-icon className="grid h-11 w-11 flex-none place-items-center rounded-xl"><Icon size={22} aria-hidden="true" /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span className="mt-0.5 block text-xs text-white/60">{hint}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

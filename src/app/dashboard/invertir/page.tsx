import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, ArrowRight, ChartNoAxesCombined, ClipboardList, Eye, Layers } from 'lucide-react';
import { InvestmentRoutes } from '@/components/dashboard/InvestmentRoutes';
import styles from '@/components/dashboard/AreaPage.module.css';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export const metadata = { title: 'Invertir | CTG One', robots: { index: false, follow: false } };

const SHORTCUTS = [
  { href: '/dashboard/invertir/solicitudes', label: 'Mis solicitudes', hint: 'Sigue el estado de lo que ya registraste', icon: ClipboardList, prefetch: false },
  { href: '/dashboard/participacion', label: 'Tu participación', hint: 'Lo que ya tienes en CTG One', icon: Layers, prefetch: true },
  { href: '/dashboard/transparencia', label: 'Transparencia', hint: 'Información de los proyectos', icon: Eye, prefetch: true },
] as const;

export default async function InvestmentDirectoryPage() {
  if (!isSupabaseConfigured) redirect('/iniciar-sesion?next=/dashboard/invertir');
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect('/iniciar-sesion?next=/dashboard/invertir');
  return (
    <main data-area="invest" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
      <div className="mx-auto max-w-4xl">
        <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3b653]"><ArrowLeft size={18} aria-hidden="true" /> Volver al inicio</Link>
        <header className={`${styles.hero} ${styles.rise} mb-7 mt-4 p-6 sm:p-8`}>
          <svg className={styles.heroArt} viewBox="0 0 160 110" fill="none" aria-hidden="true" focusable="false">
            <g className={styles.float}>
              {[22, 40, 30, 58, 46].map((h, i) => (
                <rect key={i} x={24 + i * 24} y={96 - h} width="16" height={h} rx="5" fill="rgba(var(--area-rgb),.16)" stroke="rgb(var(--area-rgb))" strokeOpacity=".7" strokeWidth="1.5" />
              ))}
            </g>
          </svg>
          <span className={styles.heroBadge}><ChartNoAxesCombined size={22} aria-hidden="true" /></span>
          <h1 className="mt-4 font-outfit text-4xl font-semibold tracking-tight sm:text-5xl">Invertir</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-white/70 sm:text-base">Conoce las modalidades disponibles, revisa sus condiciones y haz seguimiento a tus solicitudes.</p>
        </header>
        <div className={styles.rise}><InvestmentRoutes /></div>
        <nav aria-label="Accesos de inversión" className={`${styles.rise} mt-8 grid gap-3 sm:grid-cols-3`}>
          {SHORTCUTS.map(({ href, label, hint, icon: Icon, prefetch }) => (
            <Link key={href} href={href} prefetch={prefetch} className={`${styles.card} ${styles.cta} group flex min-h-16 items-center gap-3 p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3b653]`}>
              <span className={styles.heroBadge}><Icon size={18} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-white/60">{hint}</span></span>
              <ArrowRight size={16} aria-hidden="true" className={`${styles.tint} transition-transform duration-300 group-hover:translate-x-1`} />
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}

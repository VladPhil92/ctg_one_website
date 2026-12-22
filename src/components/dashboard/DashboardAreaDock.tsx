'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, GraduationCap, Home, Landmark, UserRound, WalletCards, type LucideIcon } from 'lucide-react';
import styles from './DashboardAreaDock.module.css';

type AreaKey = 'home' | 'money' | 'invest' | 'portfolio' | 'learn' | 'identity' | 'rewards';

// Navegación de orientación (solo presentación): mismas rutas y mismos colores por área que el inicio.
const AREAS: { key: AreaKey; href: string; label: string; hint: string; icon: LucideIcon }[] = [
  { key: 'home', href: '/dashboard', label: 'Inicio', hint: 'Tu resumen de hoy', icon: Home },
  { key: 'money', href: '/dashboard/wallet', label: 'Dinero', hint: 'Saldo y movimientos', icon: WalletCards },
  { key: 'invest', href: '/dashboard/invertir', label: 'Invertir', hint: 'Haz crecer tu dinero', icon: Landmark },
  { key: 'portfolio', href: '/dashboard/portafolio', label: 'Portafolio', hint: 'Lo que ya tienes', icon: BarChart3 },
  { key: 'learn', href: '/dashboard/educacion', label: 'Aprender', hint: 'Cursos y recursos', icon: GraduationCap },
  { key: 'identity', href: '/dashboard/seguridad/mfa', label: 'Cuenta', hint: 'Perfil y seguridad', icon: UserRound },
];

const ROUTES: { prefix: string; area: AreaKey; title: string }[] = [
  { prefix: '/dashboard/wallet', area: 'money', title: 'Mi dinero' },
  { prefix: '/dashboard/depositos', area: 'money', title: 'Agregar fondos' },
  { prefix: '/dashboard/historial', area: 'money', title: 'Historial de movimientos' },
  { prefix: '/dashboard/invertir', area: 'invest', title: 'Invertir' },
  { prefix: '/dashboard/inversion', area: 'invest', title: 'Inversión' },
  { prefix: '/dashboard/portafolio', area: 'portfolio', title: 'Mi portafolio' },
  { prefix: '/dashboard/participacion', area: 'portfolio', title: 'Mi participación' },
  { prefix: '/dashboard/transparencia', area: 'portfolio', title: 'Transparencia' },
  { prefix: '/dashboard/educacion', area: 'learn', title: 'Mi educación' },
  { prefix: '/dashboard/accelerate', area: 'rewards', title: 'Referidos' },
  { prefix: '/dashboard/rewards', area: 'rewards', title: 'CTG Rewards' },
  { prefix: '/dashboard/kyc', area: 'identity', title: 'Verificación de identidad' },
  { prefix: '/dashboard/identity-recovery', area: 'identity', title: 'Recuperar identidad' },
  { prefix: '/dashboard/seguridad', area: 'identity', title: 'Seguridad de tu cuenta' },
  { prefix: '/dashboard/documentos', area: 'identity', title: 'Mis documentos' },
  { prefix: '/dashboard/preferencias', area: 'identity', title: 'Preferencias' },
  { prefix: '/dashboard/notificaciones', area: 'identity', title: 'Notificaciones' },
];

export function DashboardAreaDock() {
  const pathname = usePathname() ?? '';
  if (pathname === '/dashboard') return null;
  const route = ROUTES.find(({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const area = route?.area ?? 'home';
  const current = AREAS.find(item => item.key === area);

  return (
    <>
      <div aria-hidden="true" className={styles.topLine} data-area={area} />
      <nav aria-label="Áreas de tu cuenta" className={styles.dock} data-area={area}>
        <p className={styles.where} aria-live="polite">
          <span className={styles.whereDot} aria-hidden="true" />
          <span>Estás en: <strong>{route?.title ?? current?.label}</strong></span>
        </p>
        <ul className={styles.list}>
          {AREAS.map(({ key, href, label, hint, icon: Icon }) => (
            <li key={key} className="min-w-0 flex-1">
              <Link href={href} prefetch={false} data-area={key} title={hint}
                aria-current={current?.key === key ? 'page' : undefined} className={styles.item}>
                <Icon size={20} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div aria-hidden="true" className={styles.spacer} />
    </>
  );
}

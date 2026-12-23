import type { ReactNode } from 'react';
import styles from '@/components/dashboard/AreaPage.module.css';

/** Transición suave entre áreas del dashboard. Solo opacidad y desplazamiento mínimo; sin lógica. */
export default function DashboardTemplate({ children }: { children: ReactNode }) {
  return <div className={styles.enter}>{children}</div>;
}

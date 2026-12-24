'use client';

import { useEffect } from 'react';
import { applyDashboardTheme, readDashboardTheme } from '@/lib/dashboard/theme';

/** Aplica el tema opcional solo mientras el usuario está dentro del dashboard. */
export function DashboardThemeSync() {
  useEffect(() => {
    applyDashboardTheme(readDashboardTheme());
    return () => applyDashboardTheme('default');
  }, []);
  return null;
}

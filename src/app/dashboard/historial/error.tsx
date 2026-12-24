'use client';

import { DashboardErrorState } from '@/components/dashboard/DashboardErrorState';

export default function HistoryError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <DashboardErrorState error={error} reset={reset} surface="section" title="No fue posible cargar tu historial" />;
}

'use client';

import { RefreshCw } from 'lucide-react';
import { DEFAULT_DASHBOARD_PREFERENCES, formatDashboardDate, type DashboardPreferences } from '@/lib/account/dashboard-preferences';

export function formatFinancialReadTime(value: string, preferences = DEFAULT_DASHBOARD_PREFERENCES): string | null {
  return formatDashboardDate(value, preferences, true);
}

export function DashboardFinancialSync({ asOf, loading, onRefresh, preferences = DEFAULT_DASHBOARD_PREFERENCES }: {
  preferences?: DashboardPreferences;
  asOf?: string;
  loading: boolean;
  onRefresh: () => void;
}) {
  const readTime = asOf ? formatFinancialReadTime(asOf, preferences) : null;
  return <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
    <p role="status" className="text-xs text-white/65">
      {loading ? 'Consultando información financiera…' : readTime ? `Consulta financiera: ${readTime} (${preferences.timeZone})` : 'Consulta financiera no disponible'}
    </p>
    <button type="button" disabled={loading} onClick={onRefresh}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#e3b653] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60">
      <RefreshCw size={16} aria-hidden="true" /> Actualizar información
    </button>
  </div>;
}

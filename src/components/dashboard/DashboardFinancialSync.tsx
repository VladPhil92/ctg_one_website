'use client';

import { RefreshCw } from 'lucide-react';

export function formatFinancialReadTime(value: string): string | null {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota', day: 'numeric', month: 'short',
    year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(timestamp);
}

export function DashboardFinancialSync({ asOf, loading, onRefresh }: {
  asOf?: string;
  loading: boolean;
  onRefresh: () => void;
}) {
  const readTime = asOf ? formatFinancialReadTime(asOf) : null;
  return <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
    <p role="status" className="text-xs text-white/65">
      {loading ? 'Consultando información financiera…' : readTime ? `Consulta financiera: ${readTime} (Colombia)` : 'Consulta financiera no disponible'}
    </p>
    <button type="button" disabled={loading} onClick={onRefresh}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#e3b653] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60">
      <RefreshCw size={16} aria-hidden="true" /> Actualizar información
    </button>
  </div>;
}

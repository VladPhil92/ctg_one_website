'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { buildClientErrorReport, reportClientError, type ClientErrorSurface } from '@/lib/observability/client-error-report';

// Shared error boundary UI for /dashboard/*. It keeps the session untouched,
// offers a retry (re-renders the segment) and a safe way back, and reports a
// minimal, non-personal error record only when reporting is enabled.
export function DashboardErrorState({ error, reset, surface = 'dashboard', title = 'No fue posible cargar el dashboard' }: {
  error: Error & { digest?: string };
  reset: () => void;
  surface?: ClientErrorSurface;
  title?: string;
}) {
  const pathname = usePathname();
  useEffect(() => {
    reportClientError(buildClientErrorReport(error, surface, pathname ?? '/'));
  }, [error, surface, pathname]);

  return (
    <div className="min-h-screen bg-[#030303] px-4 py-24 text-white">
      <div role="alert" className="mx-auto max-w-xl rounded-[24px] border border-white/[.09] bg-white/[.025] p-7 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-amber-300/25 bg-amber-300/[.06] text-amber-200">
          <AlertTriangle size={20} aria-hidden="true" />
        </span>
        <p className="mt-5 text-[9px] font-semibold uppercase tracking-[.2em] text-white/35">CTG ONE / PERSONAL OS</p>
        <h2 className="mt-2 font-outfit text-2xl font-semibold tracking-[-.03em]">{title}</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-white/45">
          La sesión permanece protegida y no se modificó ningún saldo ni operación. Puedes reintentar la carga o volver al inicio de tu cuenta.
        </p>
        {error.digest ? (
          <p className="mt-3 text-[11px] text-white/30">Referencia para soporte: <span className="font-mono">{error.digest}</span></p>
        ) : null}
        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-accent/30 bg-accent/[.07] px-5 text-xs font-semibold text-accent transition hover:bg-accent/[.11]"
          >
            <RefreshCw size={14} aria-hidden="true" /> Reintentar
          </button>
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 px-5 text-xs font-semibold text-white/70 transition hover:bg-white/[.05]"
          >
            <Home size={14} aria-hidden="true" /> Ir al dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { ArrowRight, Clock3, RefreshCw } from 'lucide-react';
import { useOwnerScopedRead } from '@/hooks/useOwnerScopedRead';
import { parseTopupPendingSummary } from '@/lib/account/topup-claims';
import { formatCents } from '@/lib/format';

export function DashboardTopupPreview({ userId }: { userId: string }) {
  const { state, refresh } = useOwnerScopedRead(userId, '/api/dashboard/topups?view=summary', parseTopupPendingSummary);
  return (
    <section aria-label="Recargas en verificación" className="mt-4 border-t border-white/10 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white/80"><Clock3 size={16} aria-hidden="true" /> Recargas en verificación</h2>
        <button type="button" onClick={refresh} disabled={state.status === 'loading'} className="inline-flex min-h-11 items-center gap-1.5 text-xs text-[#e3b653] disabled:opacity-50"><RefreshCw size={14} aria-hidden="true" /> Actualizar</button>
      </div>
      {state.status === 'loading' ? <p role="status" className="text-sm text-white/60">Consultando recargas…</p>
        : state.status === 'error' ? <p role="alert" className="text-sm text-amber-200">No pudimos consultar las recargas pendientes.</p>
        : state.data.pendingCount === 0 ? <p className="text-sm text-white/65">No tienes recargas pendientes.</p>
        : <div aria-live="polite">
            <p className="break-words font-outfit text-xl font-semibold text-[#e3b653]">{formatCents(state.data.pendingCents, 'COP')}</p>
            <p className="text-xs text-white/65">{state.data.hasMore ? 'Últimas 20 de más de 20 solicitudes pendientes' : state.data.pendingCount === 1 ? '1 solicitud pendiente' : state.data.pendingCount + ' solicitudes pendientes'}. No forman parte del saldo disponible.</p>
          </div>}
      <Link href="/dashboard/depositos" prefetch={false} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#e3b653]">Ver mis recargas <ArrowRight size={14} aria-hidden="true" /></Link>
    </section>
  );
}

'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { formatDuration, type InvestmentFunnelMetrics } from '@/lib/investment/funnel-metrics';
import { formatCopDots } from '@/lib/investment/status-notices';
import { INTEREST_STATUS_LABEL, type InterestStatus } from '@/lib/investment/interest-requests';

const LOAN_LABEL: Record<string, string> = {
  AWAITING_PAYMENT: 'Esperando comprobante', PAYMENT_SUBMITTED: 'Comprobante en revisión', ACTIVE: 'Activos',
  COMPLETED: 'Completados', REJECTED: 'Rechazados', EXPIRED: 'Vencidos',
};
const n = (v: number) => v.toLocaleString('es-CO');

export function InvestmentFunnelPanel() {
  const [data, setData] = useState<InvestmentFunnelMetrics | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError(false);
    try {
      const res = await fetch('/api/admin/investment/funnel', { cache: 'no-store', credentials: 'same-origin' });
      const body = await res.json();
      if (!res.ok || !body?.metrics) throw new Error('read');
      setData(body.metrics as InvestmentFunnelMetrics);
    } catch { setError(true); }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  return <section aria-labelledby="funnel-title" className="rounded-2xl border border-white/10 bg-[#101315] p-5 text-white">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="funnel-title" className="font-outfit text-xl font-semibold">Embudo de aprobación</h2>
        <p className="mt-1 text-xs text-white/60">Solicitudes de inversión y mutuos PISÁO. Cifras en pesos colombianos.</p>
      </div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-amber-200">No se pudieron leer las métricas. Intenta de nuevo.</p>}
    {data && <>
      <p className="mt-4 rounded-xl border border-[#e3b653]/30 bg-[#e3b653]/5 p-3 text-sm" role="status">
        {data.pendingTotal === 0 ? '¡Todo al día! No hay solicitudes ni comprobantes por revisar.'
          : <>Por revisar ahora: <strong>{n(data.pendingTotal)}</strong> ({n(data.interests.pendingReview)} solicitudes de inversión · {n(data.pisao.proofsPendingReview)} comprobantes de mutuo).
            {data.pisao.oldestPendingHours !== null && <> El comprobante más antiguo espera hace {formatDuration(data.pisao.oldestPendingHours)}.</>}</>}
      </p>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">Solicitudes de inversión · {n(data.interests.total)}</h3>
          <ul className="mt-2 divide-y divide-white/10 text-sm">
            {Object.entries(data.interests.byStatus).map(([s, b]) => <li key={s} className="flex justify-between gap-3 py-1.5">
              <span>{INTEREST_STATUS_LABEL[s as InterestStatus] ?? s}</span><span className="text-white/75">{n(b.count)}{b.amountCop > 0 ? ` · ${formatCopDots(b.amountCop)}` : ''}</span></li>)}
          </ul>
          <Link href="/admin/inversion/solicitudes" className="mt-2 inline-flex min-h-11 items-center text-sm text-[#e3b653]">Abrir cola de solicitudes</Link>
        </div>
        <div>
          <h3 className="text-sm font-semibold">Mutuos PISÁO · {n(data.pisao.total)}</h3>
          <ul className="mt-2 divide-y divide-white/10 text-sm">
            {Object.entries(data.pisao.byStatus).map(([s, b]) => <li key={s} className="flex justify-between gap-3 py-1.5">
              <span>{LOAN_LABEL[s] ?? s}</span><span className="text-white/75">{n(b.count)}{b.amountCop > 0 ? ` · ${formatCopDots(b.amountCop)}` : ''}</span></li>)}
          </ul>
          <p className="mt-2 text-sm">Tiempo medio de aprobación: <strong>{formatDuration(data.pisao.avgApprovalHours)}</strong>{data.pisao.approvedSamples > 0 ? ` (${n(data.pisao.approvedSamples)} aprobados)` : ''}</p>
          <Link href="/admin/inversion/mutuos" className="mt-1 inline-flex min-h-11 items-center text-sm text-[#e3b653]">Abrir cola de mutuos</Link>
        </div>
      </div>
    </>}
  </section>;
}

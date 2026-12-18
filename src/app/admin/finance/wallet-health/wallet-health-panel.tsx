'use client';
import { useCallback, useEffect, useState } from 'react';
import type { WalletOperationsSnapshot } from '@/lib/wallet/operations-dashboard-policy.mjs';

const labels = {
  criticalOpen: 'Alertas críticas abiertas',
  reconciliationOpen: 'Conciliaciones pendientes',
  authorizedStuck: 'Autorizados sin envío',
  recentFailed: 'Fallos recientes',
};
const status = { healthy: 'Sin alertas en la consulta', warning: 'Requiere revisión', critical: 'Alerta crítica' };

export default function WalletHealthPanel() {
  const [snapshot, setSnapshot] = useState<WalletOperationsSnapshot | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(false);
    setSnapshot(null);
    try {
      const response = await fetch('/api/admin/wallet/operations-health', { cache: 'no-store', signal });
      if (!response.ok) throw new Error('UNAVAILABLE');
      const data: WalletOperationsSnapshot = await response.json();
      if (!signal?.aborted) setSnapshot(data);
    } catch {
      if (!signal?.aborted) setError(true);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);
  return <section className="space-y-5">
    <button type="button" disabled={loading} onClick={() => void refresh()}
      className="rounded-lg border border-amber-500 px-4 py-2 text-amber-400 disabled:opacity-50">Actualizar estado</button>
    <div aria-live="polite">
      {loading && <p>Consultando estado…</p>}
      {error && <p role="alert">No se pudo consultar Wallet. Revise su sesión y la autenticación multifactor, o intente nuevamente.</p>}
      {snapshot && <div className="space-y-4">
        <p className={snapshot.severity === 'critical' ? 'text-red-400' : snapshot.severity === 'warning' ? 'text-amber-400' : 'text-green-400'}>
          {status[snapshot.severity]}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(labels) as Array<keyof typeof labels>).map(key => <article key={key} className="rounded-xl border border-slate-700 p-4">
            <h2 className="text-sm text-slate-400">{labels[key]}</h2>
            <p className="text-2xl font-semibold">{snapshot.counts[key]}</p>
          </article>)}
        </div>
        <p className="text-sm text-slate-400">Autorizados desde hace al menos {snapshot.thresholds.authorizedStuckAfterSeconds / 60} minutos. Fallos en las últimas {snapshot.thresholds.failedLookbackSeconds / 3600} horas.</p>
        <p className="text-sm">Secreto del trabajador {snapshot.configuration.workerSecretPresent ? 'configurado' : 'pendiente'} · RPC de Polygon {snapshot.configuration.polygonRpcConfigured ? 'configurado' : 'pendiente'}</p>
        <p className="text-sm text-slate-400">Consulta del {new Date(snapshot.observedAt).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}. La configuración indica presencia de variables y no verifica conectividad externa.</p>
      </div>}
    </div>
  </section>;
}

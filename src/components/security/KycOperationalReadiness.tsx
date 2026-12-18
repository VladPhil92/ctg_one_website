'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

type Readiness = {
  verified_profiles: number;
  unbound_verified: number;
  missing_document_binding: number;
  pending_submissions: number;
  open_recovery: number;
  risk_events_7d: number;
  key_available: boolean;
  observed_at: string;
  provider_release?: { state: string; expiresAt: number | null };
};

export function KycOperationalReadiness() {
  const [data, setData] = useState<Readiness | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/admin/kyc/readiness', { cache: 'no-store' });
      if (response.status === 403) throw new Error('Se requiere un rol autorizado y segundo factor activo.');
      if (!response.ok) throw new Error('No se pudo consultar el estado operativo.');
      const result = await response.json();
      setData(result.readiness);
    } catch (caught) {
      setData(null);
      setError(caught instanceof Error ? caught.message : 'Error de conexión.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return <section className="space-y-4 rounded-2xl border border-white/15 bg-white/[.03] p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">Estado operativo KYC</h2>
      <button type="button" disabled={loading} onClick={() => void load()} className="text-accent underline">Actualizar</button>
    </div>
    {loading && <p role="status">Consultando…</p>}
    {error && <p role="alert">{error} <Link href="/dashboard/security/identity-review" className="underline">Revisar segundo factor</Link></p>}
    {data && <>
      <p className="text-sm text-text-dim">Consulta {new Date(data.observed_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</p>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {([
          ['Perfiles verificados', data.verified_profiles],
          ['Verificados sin vinculación', data.unbound_verified],
          ['Vinculados sin documento', data.missing_document_binding],
          ['Solicitudes pendientes', data.pending_submissions],
          ['Recuperaciones abiertas', data.open_recovery],
          ['Eventos de riesgo · 7 días', data.risk_events_7d],
        ] as const).map(([label, value]) => <div key={label} className="rounded-xl border border-white/10 p-3">
          <dt className="text-sm text-text-dim">{label}</dt><dd className="mt-1 text-2xl font-semibold">{value}</dd>
        </div>)}
      </dl>
      <p className="text-sm">Proveedor asistido · {({
        disabled: 'Deshabilitado', incomplete: 'Configuración incompleta',
        approval_required: 'Pendiente de aprobación', invalid_approval: 'Aprobación inválida',
        expired: 'Aprobación vencida', ready: 'Configuración aprobada',
      } as Record<string, string>)[data.provider_release?.state ?? ''] ?? 'Sin información'}</p>
      {data.provider_release?.expiresAt && <p className="text-xs text-text-dim">Vigencia hasta {new Date(data.provider_release.expiresAt * 1000).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</p>}
      <p className="text-sm">Clave de vinculación disponible · {data.key_available ? 'Sí' : 'No'}</p>
      {(data.unbound_verified > 0 || data.missing_document_binding > 0 || !data.key_available) &&
        <p role="alert" className="text-amber-300">Hay elementos que requieren revisión operativa. Consulta la cola KYC antes de continuar.</p>}
      <p className="text-xs text-text-dim">Indicadores agregados. La disponibilidad de la clave no demuestra autenticidad documental ni sustituye la revisión humana.</p>
      <Link href="/admin/kyc" className="text-accent underline">Abrir cola KYC</Link>
    </>}
  </section>;
}


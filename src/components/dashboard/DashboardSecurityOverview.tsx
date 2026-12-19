'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, RefreshCw, ShieldCheck } from 'lucide-react';
import { identitySecurityLabel, isSecuritySummary, type SecuritySummary } from '@/lib/account/security-summary';

export function DashboardSecurityOverview({ userId }: { userId: string | null }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ owner: string | null; data: SecuritySummary | null; error: boolean }>({
    owner: null, data: null, error: false,
  });
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    if (!userId) return () => controller.abort();
    setState({ owner: userId, data: null, error: false });
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/security', {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        const data: unknown = await response.json();
        if (!response.ok || !isSecuritySummary(data) || data.ownerId !== userId) throw new Error('Invalid security summary');
        if (!controller.signal.aborted) setState({ owner: userId, data, error: false });
      } catch {
        if (!controller.signal.aborted) setState({ owner: userId, data: null, error: true });
      }
    })();
    return () => controller.abort();
  }, [userId, attempt]);

  const current = state.owner === userId ? state : null;
  const data = current?.data;
  return <section data-dash-surface aria-labelledby="dashboard-security-title" className="rounded-2xl border border-white/10 bg-[#101315] p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 id="dashboard-security-title" className="flex items-center gap-2 font-outfit text-xl font-semibold">
        <ShieldCheck size={20} className="text-[#e3b653]" aria-hidden="true" /> Seguridad de tu cuenta
      </h2>
      <Link href="/dashboard/seguridad/mfa" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]">
        Gestionar seguridad <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </div>
    {current?.error ? <p role="alert" className="text-sm text-amber-200">No fue posible consultar la seguridad.
      <button type="button" onClick={retry} className="ml-2 inline-flex min-h-11 items-center gap-1 underline"><RefreshCw size={14} /> Reintentar</button>
    </p> : !data ? <p role="status" className="text-sm text-white/65">Consultando seguridad…</p> : (
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-white/60">Identidad</dt><dd className="mt-1 font-semibold">{identitySecurityLabel(data.identity)}</dd></div>
        <div><dt className="text-white/60">Segundo factor TOTP</dt><dd className="mt-1 font-semibold">{data.mfa === 'enabled' ? 'Configurado' : data.mfa === 'not_enabled' ? 'Sin configurar' : 'No disponible'}</dd></div>
        <div><dt className="text-white/60">Sesión actual</dt><dd className="mt-1 font-semibold">{data.session === 'aal2' ? 'Segundo factor verificado' : data.session === 'aal1' ? 'Nivel básico' : 'No disponible'}</dd></div>
      </dl>
    )}
    {data && <div className="mt-4 flex flex-wrap gap-4 text-sm text-[#e3b653]">
      <Link href="/dashboard/kyc" className="inline-flex min-h-11 items-center">Revisar identidad</Link>
      {(data.identity === 'unknown' || data.mfa === 'unknown' || data.session === 'unknown') &&
        <button type="button" onClick={retry} className="min-h-11 underline">Actualizar estado</button>}
    </div>}
  </section>;
}

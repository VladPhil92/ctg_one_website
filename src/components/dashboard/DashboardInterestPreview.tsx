'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, ClipboardList, RefreshCw } from 'lucide-react';
import { INTEREST_STATUS_LABEL, isInterestPreview, type InterestPreview } from '@/lib/investment/interest-requests';

type PreviewState = { status: 'loading' | 'error' } | { status: 'ready'; data: InterestPreview };

export function DashboardInterestPreview({ userId }: { userId: string }) {
  const [state, setState] = useState<PreviewState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/investment-interests?view=summary', {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        const result: unknown = await response.json();
        if (!response.ok || !isInterestPreview(result, userId)) throw new Error('Invalid interest preview');
        if (!controller.signal.aborted) setState({ status: 'ready', data: result });
      } catch {
        if (!controller.signal.aborted) setState({ status: 'error' });
      }
    })();
    return () => controller.abort();
  }, [userId, attempt]);

  const data = state.status === 'ready' && state.data.ownerId === userId ? state.data : null;
  const loading = state.status === 'loading';
  function refresh() {
    setState({ status: 'loading' });
    setAttempt(value => value + 1);
  }

  return <section data-dash-surface aria-labelledby="interest-preview-title" aria-busy={loading}
    className="min-w-0 rounded-2xl border border-white/10 bg-[#101315] p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="interest-preview-title" className="flex min-w-0 items-center gap-2 font-outfit text-xl font-semibold">
        <ClipboardList size={20} className="shrink-0 text-[#e3b653]" aria-hidden="true" /> Seguimiento de inversión
      </h2>
      <button type="button" onClick={refresh} disabled={loading} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#e3b653] disabled:opacity-50">
        <RefreshCw size={16} aria-hidden="true" /> Actualizar
      </button>
    </div>
    {loading ? <p role="status" className="mt-2 text-sm text-white/65">Consultando solicitudes…</p>
      : !data ? <p role="alert" className="mt-2 text-sm text-amber-200">No fue posible consultar tus solicitudes. Actualiza para reintentar.</p>
      : data.consulted === 0 ? <p className="mt-2 text-sm text-white/65">Aún no has registrado solicitudes de inversión.</p>
      : <>
        <dl className="my-3 grid grid-cols-2 gap-2">
          <div className="min-w-0 rounded-xl border border-[#e3b653]/20 bg-[#e3b653]/5 p-3"><dt className="text-xs text-white/70">Abiertas</dt><dd className="mt-1 font-outfit text-2xl font-semibold text-[#e3b653]">{data.open}</dd></div>
          <div className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-3"><dt className="text-xs text-white/70">Cerradas</dt><dd className="mt-1 font-outfit text-2xl font-semibold">{data.closed}</dd></div>
        </dl>
        <p className="text-xs text-white/65">Últimas actualizaciones entre las {data.consulted} solicitudes consultadas (máx. 50).</p>
        <ul className="mt-1 divide-y divide-white/10">
          {data.recent.map(item => <li key={item.id} className="min-w-0 py-3">
            <p className="break-words text-sm font-semibold">{item.offeringLabel}</p>
            <p className="mt-1 break-words text-sm text-[#e3b653]">{INTEREST_STATUS_LABEL[item.status]}</p>
            <time dateTime={item.updatedAt} className="mt-1 block text-xs text-white/65">{new Date(item.updatedAt).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</time>
          </li>)}
        </ul>
      </>}
    <p className="mt-2 text-xs text-white/65">Solicitudes informativas, sin compromiso ni movimiento de fondos.</p>
    <Link href="/dashboard/invertir/solicitudes" prefetch={false} className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]">
      Ver mis solicitudes <ArrowRight size={16} className="shrink-0" aria-hidden="true" />
    </Link>
    {data?.consulted === 0 && <Link href="/dashboard/invertir" prefetch={false} className="ml-4 inline-flex min-h-11 items-center text-sm text-white/80">Explorar oportunidades</Link>}
  </section>;
}

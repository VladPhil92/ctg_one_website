'use client';

import { RefreshCw } from 'lucide-react';
import { ActivityTimeline } from './ActivityTimeline';
import { useActivityFeed } from './useActivityFeed';

export function ActivityCenterPage({ userId }: { userId: string }) {
  const { feed, error, seenAt, unseen, markSeen, refresh } = useActivityFeed(userId);
  return <section aria-labelledby="activity-title" className="rounded-2xl border border-white/10 bg-[#101315] p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 id="activity-title" className="font-outfit text-2xl font-semibold">Centro de actividad</h1>
      <div className="flex items-center gap-3">
        {unseen > 0 && <button type="button" onClick={markSeen} className="min-h-11 text-sm text-[#e3b653]">Marcar como vistas ({unseen})</button>}
        <button type="button" onClick={refresh} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
      </div>
    </div>
    <p className="mt-1 mb-4 text-sm text-white/65">Depósitos, aprobaciones, inversiones, mutuos y recordatorios en un solo lugar.</p>
    <div aria-live="polite">
      {!feed && !error && <p role="status" className="text-sm text-white/70">Cargando tu actividad…</p>}
      {error && !feed && <p role="status" className="text-sm text-white/70">No pudimos cargar tu actividad ahora. Intenta de nuevo en un momento.</p>}
      {feed?.partial && <p role="status" className="mb-3 rounded-lg border border-amber-400/30 p-3 text-sm text-amber-200">Algunas fuentes no respondieron; mostramos lo disponible.</p>}
    </div>
    {feed && <ActivityTimeline events={feed.events} seenAt={seenAt} filterable />}
  </section>;
}

'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, PartyPopper, RefreshCw, Sparkles } from 'lucide-react';
import { countUnseenNotices, isStatusNoticeList, type StatusNotice } from '@/lib/investment/status-notices';

const seenKey = (userId: string) => `ctg:status-notices:seen:${userId}`;

export function StatusNoticesPanel({ userId }: { userId: string }) {
  const [notices, setNotices] = useState<StatusNotice[] | null>(null);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    try { setSeenAt(window.localStorage.getItem(seenKey(userId))); } catch { setSeenAt(null); }
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/status-notices', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        const result: unknown = await response.json();
        if (!response.ok || !isStatusNoticeList(result, userId)) throw new Error('Invalid notices');
        if (!controller.signal.aborted) { setNotices(result.notices); setError(false); }
      } catch { if (!controller.signal.aborted) setError(true); }
    })();
    return () => controller.abort();
  }, [userId, attempt]);

  const markSeen = useCallback(() => {
    if (!notices?.length) return;
    const latest = notices.reduce((m, n) => (Date.parse(n.at) > Date.parse(m) ? n.at : m), notices[0].at);
    try { window.localStorage.setItem(seenKey(userId), latest); } catch { /* sin almacenamiento: el aviso sigue visible */ }
    setSeenAt(latest);
  }, [notices, userId]);

  if (!error && (!notices || notices.length === 0)) return null;
  const unseen = notices ? countUnseenNotices(notices, seenAt) : 0;
  return <section data-dash-surface aria-labelledby="status-notices-title" className="rounded-2xl border border-white/10 bg-[#101315] p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="status-notices-title" className="flex items-center gap-2 font-outfit text-xl font-semibold">
        <Sparkles size={20} className="text-[#e3b653]" aria-hidden="true" /> Novedades de tus solicitudes
        {unseen > 0 && <span className="rounded-full bg-[#e3b653]/15 px-2 py-1 text-xs text-[#e3b653]">{unseen} nueva{unseen === 1 ? '' : 's'}</span>}
      </h2>
      <div className="flex items-center gap-3">
        {unseen > 0 && (showAll || (notices?.length ?? 0) <= 4) && <button type="button" onClick={markSeen} className="min-h-11 text-sm text-[#e3b653]">Marcar como vistas</button>}
        <button type="button" onClick={() => setAttempt(n => n + 1)} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]"><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
      </div>
    </div>
    {error && !notices && <p role="status" className="mt-3 text-sm text-white/70">No pudimos cargar tus novedades ahora. Intenta de nuevo en un momento.</p>}
    <ul className="mt-3 grid gap-2">
      {(notices ?? []).slice(0, showAll ? 10 : 4).map(n => {
        const fresh = !seenAt || Date.parse(n.at) > (Number.isFinite(Date.parse(seenAt)) ? Date.parse(seenAt) : 0);
        return <li key={n.id} className={`rounded-xl border p-3 ${fresh ? 'border-[#e3b653]/40 bg-[#e3b653]/5' : 'border-white/10'}`}>
          <p className="flex items-center gap-2 text-sm font-semibold">{n.tone === 'success' && <PartyPopper size={16} className="text-[#e3b653]" aria-hidden="true" />}{n.title}</p>
          <p className="mt-1 text-sm text-white/70">{n.detail}</p>
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-white/55">
            <time dateTime={n.at}>{new Date(n.at).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })}</time>
            <Link href={n.href} prefetch={false} className="inline-flex min-h-11 items-center gap-1 text-[#e3b653]">Ver detalle <ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
        </li>;
      })}
    </ul>
    {notices && notices.length > 4 && <button type="button" onClick={() => setShowAll(v => !v)} aria-expanded={showAll} className="mt-2 min-h-11 text-sm text-[#e3b653]">{showAll ? 'Ver menos' : `Ver todas (${notices.length})`}</button>}
  </section>;
}

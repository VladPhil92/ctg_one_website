'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Bell, RefreshCw, X } from 'lucide-react';
import { ActivityTimeline } from './ActivityTimeline';
import { useActivityFeed } from './useActivityFeed';
import styles from './ActivityCenter.module.css';

export function ActivityBell({ userId }: { userId: string }) {
  const { feed, error, seenAt, unseen, markSeen, refresh } = useActivityFeed(userId);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !trigger.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [open]);

  const label = unseen > 0 ? `Actividad: ${unseen} novedad${unseen === 1 ? '' : 'es'} sin ver` : 'Actividad: sin novedades';
  return <div className={styles.root}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={id} aria-haspopup="dialog" aria-label={label}
      onClick={() => setOpen(v => !v)} className={`${styles.bell} grid h-11 w-11 place-items-center rounded-full text-white/80 hover:text-white`}>
      <Bell size={20} aria-hidden="true" />
      {unseen > 0 && <span className={styles.badge} aria-hidden="true">{unseen > 9 ? '9+' : unseen}</span>}
    </button>
    {open && <div ref={panel} id={id} role="dialog" aria-label="Centro de actividad" tabIndex={-1} className={`${styles.panel} p-4`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-outfit text-lg font-semibold">Tu actividad</h2>
        <div className="flex items-center">
          <button type="button" onClick={refresh} aria-label="Actualizar actividad" className="grid h-11 w-11 place-items-center text-white/70"><RefreshCw size={16} aria-hidden="true" /></button>
          <button type="button" onClick={() => { setOpen(false); trigger.current?.focus(); }} aria-label="Cerrar actividad" className="grid h-11 w-11 place-items-center text-white/70"><X size={18} aria-hidden="true" /></button>
        </div>
      </div>
      <div aria-live="polite">
        {!feed && !error && <p role="status" className="text-sm text-white/70">Cargando tu actividad…</p>}
        {error && !feed && <p role="status" className="text-sm text-white/70">No pudimos cargar tu actividad ahora. Intenta de nuevo en un momento.</p>}
        {feed?.partial && <p role="status" className="mb-3 rounded-lg border border-amber-400/30 p-2 text-xs text-amber-200">Algunas novedades no cargaron. Mostramos lo que sí está disponible.</p>}
      </div>
      {feed && <ActivityTimeline events={feed.events} seenAt={seenAt} limit={6} onNavigate={() => setOpen(false)} />}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        {unseen > 0 && <button type="button" onClick={markSeen} className="min-h-11 text-sm text-[#e3b653]">Marcar como vistas</button>}
        <Link href="/dashboard/actividad" prefetch={false} onClick={() => setOpen(false)} className="ml-auto inline-flex min-h-11 items-center text-sm font-semibold text-[#e3b653]">Ver toda la actividad</Link>
      </div>
    </div>}
  </div>;
}

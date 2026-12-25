'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  ACTIVITY_AREAS, ACTIVITY_AREA_LABEL, groupActivityByDay, type ActivityArea, type ActivityEvent,
} from '@/lib/account/activity-center';
import { EmptyState } from './AreaIllustrations';
import styles from './ActivityCenter.module.css';

const dayLabel = (key: string) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - 86_400_000));
  if (key === 'pending') return 'Por hacer';
  if (key === today) return 'Hoy';
  if (key === yesterday) return 'Ayer';
  return new Date(`${key}T12:00:00-05:00`).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'long' });
};
const isFresh = (e: ActivityEvent, seenAt: string | null) => Boolean(e.pending) || Date.parse(e.at) > (seenAt && Number.isFinite(Date.parse(seenAt)) ? Date.parse(seenAt) : 0);

export function ActivityTimeline({ events, seenAt, filterable = false, limit, onNavigate, initialArea = 'all' }: {
  events: readonly ActivityEvent[]; seenAt: string | null; filterable?: boolean; limit?: number; onNavigate?: () => void; initialArea?: ActivityArea | 'all';
}) {
  const [area, setArea] = useState<ActivityArea | 'all'>(initialArea);
  const shown = useMemo(() => {
    const list = area === 'all' ? events : events.filter(e => e.area === area);
    return limit ? list.slice(0, limit) : list;
  }, [events, area, limit]);
  const groups = useMemo(() => groupActivityByDay(shown), [shown]);
  return <div className={styles.root}>
    {filterable && <div role="group" aria-label="Filtrar por área" className="mb-4 flex flex-wrap gap-2">
      {(['all', ...ACTIVITY_AREAS] as const).map(a => <button key={a} type="button" data-area={a === 'all' ? undefined : a} aria-pressed={area === a}
        onClick={() => setArea(a)} className={`${styles.chip} min-h-11 px-4 text-sm ${a === 'all' ? 'border-white/30 text-white/80' : ''}`}>
        {a === 'all' ? 'Todo' : ACTIVITY_AREA_LABEL[a]}</button>)}
    </div>}
    {shown.length === 0 && (filterable
      ? <div role="status"><EmptyState kind="activity" title="Aún no hay movimientos para mostrar.">
        <p className="mt-1 text-sm text-white/70">Cuando deposites, invistas o avances en una solicitud, lo verás aquí.</p></EmptyState></div>
      : <p role="status" className="rounded-xl border border-white/10 p-4 text-sm text-white/70">
        Aún no hay movimientos para mostrar. Cuando deposites, invistas o avances en una solicitud, lo verás aquí.</p>)}
    {groups.map(g => <section key={g.day} aria-label={dayLabel(g.day)} className="mb-3">
      <h3 className={`${styles.day} py-2 text-xs font-semibold uppercase tracking-[.14em] text-white/60`}>{dayLabel(g.day)}</h3>
      <ol className={styles.timeline}>
        {g.events.map(e => <li key={e.id} data-area={e.area} data-fresh={isFresh(e, seenAt)} data-pending={e.pending ? 'true' : undefined} className={styles.item}>
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span className={`${styles.tint} text-[11px] font-bold uppercase tracking-wider`}>{ACTIVITY_AREA_LABEL[e.area]}</span>
            {isFresh(e, seenAt) && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/80">Nuevo</span>}
          </p>
          <p className="mt-1 text-sm font-semibold">{e.title}</p>
          <p className="mt-1 text-sm text-white/70">{e.detail}</p>
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-white/60">
            <time dateTime={e.at}>{new Date(e.at).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })}</time>
            <Link href={e.href} prefetch={false} onClick={onNavigate} className={`${styles.link} ${styles.tint} inline-flex min-h-11 items-center gap-1`}>
              Ver detalle <ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
        </li>)}
      </ol>
    </section>)}
  </div>;
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { countUnseenActivity, isActivityFeed, latestSeenThrough, parseSeenThrough, type ActivityFeed } from '@/lib/account/activity-center';

const seenKey = (userId: string) => `ctg:activity-center:seen:${userId}`;

const readLocal = (userId: string): string | null => { try { return window.localStorage.getItem(seenKey(userId)); } catch { return null; } };
const writeLocal = (userId: string, value: string) => { try { window.localStorage.setItem(seenKey(userId), value); } catch { /* sin almacenamiento: sigue visible */ } };

/**
 * Lee el centro de actividad del usuario. "Visto" se guarda primero en este navegador (siempre funciona) y,
 * si la tabla de "leído" existe (migración 0193), se sincroniza entre dispositivos. Si el servidor no
 * responde, se conserva el valor local sin mostrar error.
 */
export function useActivityFeed(userId: string) {
  const [feed, setFeed] = useState<ActivityFeed | null>(null);
  const [error, setError] = useState(false);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setSeenAt(readLocal(userId));
    const controller = new AbortController();
    // "Leído" en el servidor: mejora opcional; cualquier fallo se ignora y queda la marca local.
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/activity-center/seen', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const result = await response.json() as { ownerId?: unknown; seenThrough?: unknown };
        if (result.ownerId !== userId) return;
        const remote = parseSeenThrough(result.seenThrough);
        if (!remote || controller.signal.aborted) return;
        const merged = latestSeenThrough(readLocal(userId), remote);
        if (merged) { writeLocal(userId, merged); setSeenAt(merged); }
      } catch { /* sin sincronización: se queda lo local */ }
    })();
    setError(false);
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/activity-center', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        const result: unknown = await response.json();
        if (!response.ok || !isActivityFeed(result, userId)) throw new Error('Invalid activity feed');
        if (!controller.signal.aborted) setFeed(result);
      } catch { if (!controller.signal.aborted) setError(true); }
    })();
    return () => controller.abort();
  }, [userId, attempt]);

  const markSeen = useCallback(() => {
    if (!feed?.events.length) return;
    const latest = feed.events.reduce((m, e) => (Date.parse(e.at) > Date.parse(m) ? e.at : m), feed.events[0].at);
    const next = latestSeenThrough(readLocal(userId), latest) ?? latest;
    writeLocal(userId, next);
    setSeenAt(next);
    void fetch('/api/dashboard/activity-center/seen', {
      method: 'PATCH', credentials: 'same-origin', cache: 'no-store', keepalive: true,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seenThrough: next }),
    }).catch(() => { /* sin red o sin migración: queda la marca local */ });
  }, [feed, userId]);

  const unseen = feed ? countUnseenActivity(feed.events, seenAt) : 0;
  return { feed, error, seenAt, unseen, markSeen, refresh: () => setAttempt(n => n + 1) };
}

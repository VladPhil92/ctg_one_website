'use client';

import { useCallback, useEffect, useState } from 'react';
import { countUnseenActivity, isActivityFeed, type ActivityFeed } from '@/lib/account/activity-center';

const seenKey = (userId: string) => `ctg:activity-center:seen:${userId}`;

/** Lee el centro de actividad del usuario. "Visto" vive en este navegador: no hay estado nuevo en servidor. */
export function useActivityFeed(userId: string) {
  const [feed, setFeed] = useState<ActivityFeed | null>(null);
  const [error, setError] = useState(false);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    try { setSeenAt(window.localStorage.getItem(seenKey(userId))); } catch { setSeenAt(null); }
    const controller = new AbortController();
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
    try { window.localStorage.setItem(seenKey(userId), latest); } catch { /* sin almacenamiento: sigue visible */ }
    setSeenAt(latest);
  }, [feed, userId]);

  const unseen = feed ? countUnseenActivity(feed.events, seenAt) : 0;
  return { feed, error, seenAt, unseen, markSeen, refresh: () => setAttempt(n => n + 1) };
}

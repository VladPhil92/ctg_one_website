'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_DASHBOARD_PREFERENCES, isDashboardPreferences, type DashboardPreferences } from '@/lib/account/dashboard-preferences';

export function useDashboardPreferences(ownerId: string | null) {
  const [state, setState] = useState<{ owner: string | null; preferences: DashboardPreferences; configured: boolean; status: 'loading' | 'ready' | 'error' }>({
    owner: null, preferences: DEFAULT_DASHBOARD_PREFERENCES, configured: false, status: 'loading',
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    if (!ownerId) return () => controller.abort();
    setState({ owner: ownerId, preferences: DEFAULT_DASHBOARD_PREFERENCES, configured: false, status: 'loading' });
    void (async () => {
      try {
        const r = await fetch('/api/dashboard/preferences', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        const data = await r.json();
        if (!r.ok || data.ownerId !== ownerId || !isDashboardPreferences(data.preferences) || typeof data.configured !== 'boolean') throw new Error('Invalid preferences');
        if (!controller.signal.aborted) setState({ owner: ownerId, preferences: data.preferences, configured: data.configured, status: 'ready' });
      } catch {
        if (!controller.signal.aborted) setState({ owner: ownerId, preferences: DEFAULT_DASHBOARD_PREFERENCES, configured: false, status: 'error' });
      }
    })();
    return () => controller.abort();
  }, [ownerId, attempt]);
  const current = state.owner === ownerId ? state : { preferences: DEFAULT_DASHBOARD_PREFERENCES, configured: false, status: 'loading' as const };
  return { ...current, refresh: () => setAttempt(n => n + 1) };
}

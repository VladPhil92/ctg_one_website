'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { isDashboardFinancialSnapshot, type DashboardFinancialSnapshot } from '@/lib/account/financial-snapshot';

type State = { owner: string | null; status: 'loading' | 'ready' | 'error'; data: DashboardFinancialSnapshot | null };

export function useDashboardFinancial() {
  const { userId } = useAuth();
  const [state, setState] = useState<State>({ owner: null, status: 'loading', data: null });
  const controller = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    controller.current?.abort();
    if (!userId) {
      setState({ owner: null, status: 'error', data: null });
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setState({ owner: userId, status: 'loading', data: null });
    try {
      const response = await fetch('/api/dashboard/financial', {
        credentials: 'same-origin', cache: 'no-store', signal: request.signal,
      });
      const data: unknown = await response.json();
      if (!response.ok || !isDashboardFinancialSnapshot(data) || data.ownerId !== userId) throw new Error('Invalid financial snapshot');
      if (!request.signal.aborted) setState({ owner: userId, status: 'ready', data });
    } catch {
      if (!request.signal.aborted) setState({ owner: userId, status: 'error', data: null });
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => { window.removeEventListener('focus', onFocus); controller.current?.abort(); };
  }, [refresh]);

  // Never expose a previous account's data during an identity change.
  const current = state.owner === userId ? state : { status: 'loading' as const, data: null };
  return { status: current.status, snapshot: current.data, refresh };
}

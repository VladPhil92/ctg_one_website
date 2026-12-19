'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { DEFAULT_DASHBOARD_PREFERENCES, isDashboardPreferences, type DashboardPreferences } from '@/lib/account/dashboard-preferences';

type State = { owner: string | null; status: 'idle' | 'loading' | 'ready' | 'error'; preferences: DashboardPreferences };
type ContextValue = { preferences: DashboardPreferences; status: State['status']; save: (p: DashboardPreferences) => Promise<boolean>; retry: () => void };
const Context = createContext<ContextValue | null>(null);
const initial: State = { owner: null, status: 'idle', preferences: DEFAULT_DASHBOARD_PREFERENCES };

export function DashboardPreferencesProvider({ children }: { children: ReactNode }) {
  const { userId, isAuthenticated } = useAuth();
  const { setLocale } = useLanguage();
  const owner = isAuthenticated ? userId : null;
  const current = useRef(owner);
  current.current = owner;
  const [state, setState] = useState<State>(initial);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);

  useEffect(() => {
    if (!owner) { setState(initial); return; }
    const controller = new AbortController();
    setState({ owner, status: 'loading', preferences: DEFAULT_DASHBOARD_PREFERENCES });
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/preferences', { cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (!response.ok || data.ownerId !== owner || !isDashboardPreferences(data.preferences)) throw new Error();
        if (controller.signal.aborted || current.current !== owner) return;
        setState({ owner, status: 'ready', preferences: data.preferences });
        setLocale(data.preferences.locale ?? (navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'));
      } catch {
        if (!controller.signal.aborted && current.current === owner)
          setState({ owner, status: 'error', preferences: DEFAULT_DASHBOARD_PREFERENCES });
      }
    })();
    return () => controller.abort();
  }, [owner, attempt, setLocale]);

  const save = useCallback(async (preferences: DashboardPreferences) => {
    if (!owner || !isDashboardPreferences(preferences)) return false;
    try {
      const response = await fetch('/api/dashboard/preferences', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(preferences),
      });
      const data = await response.json();
      if (!response.ok || data.ownerId !== owner || current.current !== owner || !isDashboardPreferences(data.preferences)) return false;
      setState({ owner, status: 'ready', preferences: data.preferences });
      if (data.preferences.locale) setLocale(data.preferences.locale);
      else setLocale(navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en');
      return true;
    } catch { return false; }
  }, [owner, setLocale]);

  const visible = state.owner === owner ? state : { ...initial, status: owner ? 'loading' as const : 'idle' as const };
  return <Context.Provider value={{ preferences: visible.preferences, status: visible.status, save, retry }}>{children}</Context.Provider>;
}

export function useDashboardPreferences() {
  const value = useContext(Context);
  if (!value) throw new Error('DashboardPreferencesProvider is required');
  return value;
}

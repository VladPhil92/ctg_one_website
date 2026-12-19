'use client';

import Link from 'next/link';
import { DEFAULT_DASHBOARD_PREFERENCES, formatDashboardDate, type DashboardPreferences } from '@/lib/account/dashboard-preferences';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, RefreshCw } from 'lucide-react';
import { isNotificationInbox, notificationCopy, type NotificationInbox } from '@/lib/account/notification-inbox';

export function DashboardNotificationInbox({ userId, preferences = DEFAULT_DASHBOARD_PREFERENCES }: { userId: string | null; preferences?: DashboardPreferences }) {
  const [data, setData] = useState<NotificationInbox | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<string | null>(null);
  const [writeError, setWriteError] = useState(false);
  const activeUser = useRef(userId);
  useEffect(() => { activeUser.current = userId; }, [userId]);
  const refresh = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(false);
    if (!userId) { setBusy(false); return () => controller.abort(); }
    setBusy(true);
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/notifications', { cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
        const result: unknown = await response.json();
        if (!response.ok || !isNotificationInbox(result, userId)) throw new Error('Invalid inbox');
        if (!controller.signal.aborted) setData(result);
      } catch { if (!controller.signal.aborted) setError(true); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    })();
    return () => controller.abort();
  }, [userId, attempt]);

  async function markRead(id: string) {
    if (pending || !userId) return;
    const owner = userId;
    setPending(id);
    setWriteError(false);
    try {
      const response = await fetch('/api/dashboard/notifications', {
        method: 'PATCH', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error('Unable to mark read');
      if (activeUser.current === owner) refresh();
    } catch { if (activeUser.current === owner) setWriteError(true); }
    finally { if (activeUser.current === owner) setPending(null); }
  }

  const inbox = data?.ownerId === userId ? data : null;
  const visibleItems = inbox?.items.filter(item => preferences.inbox === 'all' || !item.readAt) ?? [];
  return <section aria-labelledby="notification-inbox-title" className="rounded-2xl border border-white/10 bg-[#101315] p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="notification-inbox-title" className="flex items-center gap-2 font-outfit text-xl font-semibold">
        <Bell size={20} className="text-[#e3b653]" aria-hidden="true" /> Notificaciones
        {inbox && inbox.unread > 0 && <span className="rounded-full bg-[#e3b653]/15 px-2 py-1 text-xs text-[#e3b653]">{inbox.unread} sin leer</span>}
      </h2>
      <button type="button" onClick={refresh} disabled={busy} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]">
        <RefreshCw size={16} aria-hidden="true" /> Actualizar
      </button>
    </div>
    {busy ? <p role="status" className="text-sm text-white/65">Consultando notificaciones…</p>
      : error ? <p role="alert" className="text-sm text-amber-200">No fue posible consultar las notificaciones. Reintenta.</p>
      : visibleItems.length ? <ul className="divide-y divide-white/10">
        {visibleItems.map(item => <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{notificationCopy[item.kind].title} <span className="text-xs font-normal text-white/55">· {item.readAt ? 'Leída' : 'Sin leer'}</span></p>
            <p className="mt-1 text-sm text-white/65">{notificationCopy[item.kind].detail}</p>
            <p className="mt-1 text-xs text-white/55">{formatDashboardDate(item.createdAt, preferences) ?? 'Fecha no disponible'}</p>
          </div>
          <Link href="/dashboard/historial" prefetch={false} className="min-h-11 content-center text-sm text-[#e3b653]">Ver historial</Link>
          {!item.readAt && <button type="button" disabled={!!pending} onClick={() => void markRead(item.id)}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-white/15 px-3 text-sm">
            <Check size={15} aria-hidden="true" /> {pending === item.id ? 'Guardando…' : 'Marcar leída'}
          </button>}
        </li>)}
      </ul> : <p className="mt-2 text-sm text-white/65">{preferences.inbox === 'unread' ? 'No tienes notificaciones sin leer.' : 'Aún no tienes notificaciones disponibles.'}</p>}
    {writeError && <p role="alert" className="text-sm text-amber-200">No se pudo marcar como leída. Inténtalo de nuevo.</p>}
    {inbox?.items.length === 50 && <p className="mt-2 text-xs text-white/55">Se muestran las 50 notificaciones más recientes.</p>}
  </section>;
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Check, RefreshCw } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isInboxNotification, notificationCopy, type InboxNotification } from '@/lib/account/notification-inbox';

type View = { owner: string; items: InboxNotification[]; unread: number; nextPage: number | null; loading: boolean; error: boolean };

export function AccountNotifications({ ownerId }: { ownerId: string }) {
  const { userId } = useAuth();
  const [view, setView] = useState<View | null>(null);
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (!userId || userId !== ownerId) return;
    const controller = new AbortController();
    setView(previous => ({ owner: userId, items: page && previous?.owner === userId ? previous.items : [],
      unread: page && previous?.owner === userId ? previous.unread : 0, nextPage: null, loading: true, error: false }));
    void (async () => {
      try {
        const response = await fetch(`/api/dashboard/notifications?page=${page}`, {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok || data.ownerId !== userId || !Array.isArray(data.items) || !data.items.every(isInboxNotification) ||
            !Number.isSafeInteger(data.unread) || data.unread < 0 ||
            !(data.nextPage === null || data.nextPage === page + 1)) throw new Error();
        if (!controller.signal.aborted) setView(previous => {
          const items: InboxNotification[] = page && previous?.owner === userId ? previous.items : [];
          return { owner: userId, items: [...new Map([...items, ...data.items].map((item: InboxNotification) => [item.id, item] as const)).values()],
            unread: data.unread, nextPage: data.nextPage, loading: false, error: false };
        });
      } catch {
        if (!controller.signal.aborted) setView(previous => ({ owner: userId,
          items: previous?.owner === userId ? previous.items : [], unread: previous?.owner === userId ? previous.unread : 0,
          nextPage: null, loading: false, error: true }));
      }
    })();
    return () => controller.abort();
  }, [userId, ownerId, page, attempt]);

  const refresh = useCallback(() => { setPage(0); setAttempt(n => n + 1); }, []);
  async function markRead(id?: string) {
    if (saving || userId !== ownerId) return;
    setSaving(true);
    setSaveError(false);
    try {
      const response = await fetch('/api/dashboard/notifications', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      const data = await response.json();
      if (!response.ok || data.ownerId !== ownerId) throw new Error();
      refresh();
    } catch { setSaveError(true); }
    finally { setSaving(false); }
  }

  const current = userId === ownerId && view?.owner === userId ? view : null;
  const items = (current?.items ?? []).filter(item => filter === 'all' || !item.read_at);
  return <section aria-labelledby="notifications-title" className="space-y-5">
    <header>
      <p className="text-xs font-semibold uppercase tracking-widest text-[#e3b653]">CTG One</p>
      <h1 id="notifications-title" className="mt-2 font-outfit text-4xl font-semibold">Notificaciones</h1>
      <p className="mt-2 text-white/70">Consulta las novedades de tus pedidos de inversión.</p>
    </header>
    <div className="flex flex-wrap items-center gap-3">
      <span role="status" className="text-sm text-white/70">{current ? `${current.unread} sin leer` : 'Consultando…'}</span>
      <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')} className="min-h-11 rounded-xl border border-white/20 px-4">Todas</button>
      <button type="button" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')} className="min-h-11 rounded-xl border border-white/20 px-4">Sin leer</button>
      <button type="button" disabled={saving || !current?.unread} onClick={() => void markRead()}
        className="min-h-11 rounded-xl border border-[#e3b653]/50 px-4 text-[#e3b653] disabled:opacity-50">Marcar todas como leídas</button>
    </div>
    {saveError && <p role="alert" className="text-amber-200">No fue posible guardar la lectura. Intenta de nuevo.</p>}
    {(!current || current.loading) && <p role="status">Consultando notificaciones…</p>}
    {current?.error && <div role="alert" className="text-amber-200">No fue posible consultar las notificaciones.
      <button type="button" onClick={refresh} className="ml-3 inline-flex min-h-11 items-center gap-2 underline"><RefreshCw size={16} /> Reintentar</button></div>}
    {current && !current.loading && !current.error && !items.length && <p role="status" className="text-white/65">No hay notificaciones en esta vista.</p>}
    <ul className="grid gap-3">
      {items.map(item => <li key={item.id} className="rounded-2xl border border-white/10 bg-[#101315] p-5">
        <div className="flex items-start gap-3">
          <Bell size={20} className="mt-1 shrink-0 text-[#e3b653]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{notificationCopy[item.kind].title}</h2>
            <p className="mt-1 text-sm text-white/70">{notificationCopy[item.kind].detail}</p>
            <p className="mt-2 text-xs text-white/60">{new Date(item.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })} · {item.read_at ? 'Leída' : 'Sin leer'}</p>
            <div className="mt-2 flex flex-wrap gap-4 text-sm text-[#e3b653]">
              <Link href="/inversion/app" prefetch={false} className="inline-flex min-h-11 items-center underline">Ver portafolio</Link>
              {!item.read_at && <button type="button" disabled={saving} onClick={() => void markRead(item.id)} className="inline-flex min-h-11 items-center gap-1"><Check size={16} /> Marcar como leída</button>}
            </div>
          </div>
        </div>
      </li>)}
    </ul>
    {current && !current.loading && !current.error && current.nextPage !== null &&
      <button type="button" onClick={() => setPage(current.nextPage!)} className="min-h-11 rounded-xl border border-[#e3b653]/50 px-4 text-[#e3b653]">Cargar más</button>}
  </section>;
}

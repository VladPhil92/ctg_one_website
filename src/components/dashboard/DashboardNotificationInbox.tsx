'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Bell, Check, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { filterNotifications, type ReadFilter, type KindFilter } from '@/lib/account/notification-filters';
import { isNotificationInbox, notificationCopy, type NotificationInbox } from '@/lib/account/notification-inbox';
import { EmptyState } from './AreaIllustrations';
import styles from './NotificationVisual.module.css';

export function DashboardNotificationInbox({ userId, expanded = false }: { userId: string | null; expanded?: boolean }) {
  const { locale } = useLanguage();
  const t = (es: string, en: string) => locale === 'es' ? es : en;
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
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
  const filtered = filterNotifications(inbox?.items ?? [], readFilter, kindFilter);
  const visible = expanded ? filtered : filtered.slice(0, 3);
  const Heading = expanded ? 'h1' : 'h2';
  return <section data-dash-surface aria-labelledby="notification-inbox-title" className="rounded-2xl border border-white/10 bg-[#101315] p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Heading id="notification-inbox-title" className={expanded ? "flex items-center gap-2 font-outfit text-2xl font-semibold" : "flex items-center gap-2 font-outfit text-xl font-semibold"}>
        <Bell size={20} className="text-[#e3b653]" aria-hidden="true" /> Notificaciones
        {inbox && inbox.unread > 0 && <span className="rounded-full bg-[#e3b653]/15 px-2 py-1 text-xs text-[#e3b653]">{inbox.unread} sin leer</span>}
      </Heading>
      <button type="button" onClick={refresh} disabled={busy} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#e3b653]">
        <RefreshCw size={16} aria-hidden="true" /> Actualizar
      </button>
    </div>
    {expanded && <div data-no-translate className="my-4 grid gap-3 sm:grid-cols-2">
      <label className="text-sm text-white/75">{t("Estado", "Status")}
        <select value={readFilter} onChange={e => setReadFilter(e.target.value as ReadFilter)} className="mt-1 block min-h-11 w-full rounded-lg border border-white/20 bg-[#191c20] px-3">
          <option value="all">{t("Todas", "All")}</option><option value="unread">{t("Sin leer", "Unread")}</option><option value="read">{t("Leídas", "Read")}</option>
        </select>
      </label>
      <label className="text-sm text-white/75">{t("Tipo", "Type")}
        <select value={kindFilter} onChange={e => setKindFilter(e.target.value as KindFilter)} className="mt-1 block min-h-11 w-full rounded-lg border border-white/20 bg-[#191c20] px-3">
          <option value="all">{t("Todos", "All")}</option><option value="investment.payment.reconciled">{t("Pago conciliado", "Payment reconciled")}</option><option value="investment.payout.confirmed">{t("Retiro confirmado", "Withdrawal confirmed")}</option>
        </select>
      </label>
    </div>}
    {busy ? <p role="status" className="text-sm text-white/65">Consultando notificaciones…</p>
      : error ? <p role="alert" className="text-sm text-amber-200">No fue posible consultar las notificaciones. Reintenta.</p>
      : visible.length ? <ul className="divide-y divide-white/10">
        {visible.map(item => <li key={item.id} data-unread={!item.readAt} className={`${styles.row} flex flex-wrap items-center gap-3 py-3`}>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{notificationCopy[item.kind].title} <span className="text-xs font-normal text-white/55">· {item.readAt ? 'Leída' : 'Sin leer'}</span></p>
            <p className="mt-1 text-sm text-white/65">{notificationCopy[item.kind].detail}</p>
            <p className="mt-1 text-xs text-white/55">{new Date(item.createdAt).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</p>
          </div>
          <Link href="/dashboard/historial" prefetch={false} className="min-h-11 content-center text-sm text-[#e3b653]">Ver historial</Link>
          {!item.readAt && <button type="button" disabled={!!pending} onClick={() => void markRead(item.id)}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-white/15 px-3 text-sm">
            <Check size={15} aria-hidden="true" /> {pending === item.id ? 'Guardando…' : 'Marcar leída'}
          </button>}
        </li>)}
      </ul> : (() => {
        const message = inbox?.items.length ? t("No hay notificaciones que coincidan con los filtros.", "No notifications match these filters.") : t("Aún no tienes notificaciones disponibles.", "No notifications available yet.");
        // The illustration is only for the full page; the compact preview on the home keeps its one line.
        return expanded ? <div data-no-translate><EmptyState kind="activity" title={message} /></div> : <p className="mt-2 text-sm text-white/65" data-no-translate>{message}</p>;
      })()}
    {writeError && <p role="alert" className="text-sm text-amber-200">No se pudo marcar como leída. Inténtalo de nuevo.</p>}
    {!expanded && <Link href="/dashboard/notificaciones" prefetch={false} className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]" data-no-translate>{t("Ver centro de notificaciones", "View notification center")} <ArrowRight size={16} /></Link>}
    {expanded && inbox?.items.length === 50 && <p className="mt-2 text-xs text-white/55">Se muestran las 50 notificaciones más recientes.</p>}
  </section>;
}

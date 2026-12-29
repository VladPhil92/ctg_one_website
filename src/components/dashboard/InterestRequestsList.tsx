'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { INTEREST_SEEN_STORAGE_KEY, INTEREST_STATUS_LABEL, isOpenInterestStatus, type InterestRequestView } from '@/lib/investment/interest-requests';
import { formatCOP } from '@/lib/investment/interest-format';

const fmt = (v: string) => new Date(v).toLocaleString('es-CO', { timeZone: 'America/Bogota' });
const MODALITY: Record<string, string> = { acciones: 'Participación en utilidades', franquicias: 'Franquicia', financiamiento: 'Financiamiento privado' };

export function InterestRequestsList({ ownerId }: { ownerId: string }) {
  const [items, setItems] = useState<InterestRequestView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [query, setQuery] = useState('');
  const activeRequest = useRef<AbortController | null>(null);
  const withdrawing = useRef(false);
  const load = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/dashboard/investment-interests', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
      const data = await response.json();
      if (!response.ok || data.ownerId !== ownerId || !Array.isArray(data.requests)) throw new Error('invalid');
      if (!controller.signal.aborted) {
        setItems(data.requests);
        window.localStorage.setItem(`${INTEREST_SEEN_STORAGE_KEY}:${ownerId}`, new Date().toISOString());
      }
    } catch {
      if (!controller.signal.aborted) {
        setItems(null);
        setError('No fue posible consultar tus solicitudes. Intenta de nuevo.');
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [ownerId]);
  useEffect(() => {
    void load();
    return () => activeRequest.current?.abort();
  }, [load]);

  async function withdraw(id: string) {
    if (withdrawing.current || loading) return;
    if (!window.confirm('¿Retirar esta solicitud? Podrás registrar otra más adelante.')) return;
    withdrawing.current = true;
    setBusyId(id); setError(null); setFeedback(null);
    try {
      const response = await fetch('/api/dashboard/investment-interests', {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'withdraw' }),
      });
      if (!response.ok) throw new Error('failed');
      setFeedback('Solicitud retirada correctamente.');
      await load();
    } catch { setError('No fue posible confirmar el retiro. Actualiza para consultar el estado.'); setItems(null); }
    finally { withdrawing.current = false; setBusyId(null); }
  }

  const open = items?.filter(item => isOpenInterestStatus(item.status)).length ?? 0;
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-CO');
  const search = normalize(query.trim());
  const visible = items?.filter(item => {
    const isOpen = isOpenInterestStatus(item.status);
    return (filter === 'all' || (filter === 'open' ? isOpen : !isOpen)) &&
      (!search || normalize(`${item.offeringLabel} ${MODALITY[item.modality]} ${INTEREST_STATUS_LABEL[item.status]}`).includes(search));
  });

  return <section aria-labelledby="interest-title">
    <h1 id="interest-title" className="font-outfit text-3xl font-semibold sm:text-4xl">Mis solicitudes de inversión</h1>
    <p className="mt-2 text-sm text-white/70">Sigue el estado de las solicitudes que registraste. Son solicitudes de información sin compromiso: no implican cobros, reservas ni contratos.</p>
    <div className="mt-4 flex justify-end">
      <button type="button" onClick={() => { setFeedback(null); void load(); }} disabled={loading || busyId !== null} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653] disabled:opacity-50"><RefreshCw size={16} aria-hidden="true" /> {loading ? 'Actualizando…' : 'Actualizar'}</button>
    </div>
    {error && <p role="alert" className="rounded-xl border border-amber-400/30 p-4 text-sm text-amber-200">{error}</p>}
    {feedback && <p role="status" className="mb-3 text-sm text-emerald-300">{feedback}</p>}
    {loading && <p role="status" className="text-sm text-white/65">Consultando solicitudes…</p>}
    {items && items.length === 0 && <div className="rounded-2xl border border-white/10 bg-[#101315] p-5">
      <p className="text-white/70">Aún no has registrado solicitudes.</p>
      <Link href="/dashboard/invertir" prefetch={false} className="mt-3 inline-flex min-h-11 items-center gap-2 text-[#e3b653]">Explorar modalidades <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>}
    {items && items.length > 0 && <div className="mb-5 space-y-4" aria-busy={loading}>
      <dl className="grid grid-cols-3 gap-2 sm:gap-3">
        {[['Consultadas', items.length], ['Abiertas', open], ['Cerradas', items.length - open]].map(([label, count]) => <div key={label} className="min-w-0 rounded-xl border border-white/10 bg-[#101315] p-3 sm:p-4"><dt className="text-xs text-white/65 sm:text-sm">{label}</dt><dd className="mt-1 font-outfit text-2xl font-semibold text-[#e3b653]">{count}</dd></div>)}
      </dl>
      <p className="text-xs text-white/65">Resumen de las últimas 50 solicitudes disponibles. Los importes de referencia no representan saldo ni capital invertido.</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="flex flex-1 flex-col gap-1 text-sm text-white/80">Buscar solicitud
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Negocio, modalidad o estado" className="min-h-11 rounded-xl border border-white/20 bg-[#101315] px-3 text-white" />
        </label>
        <label className="flex flex-col gap-1 text-sm text-white/80">Estado
          <select value={filter} onChange={event => { const value = event.target.value; if (value === 'all' || value === 'open' || value === 'closed') setFilter(value); }} className="min-h-11 rounded-xl border border-white/20 bg-[#101315] px-3 text-white">
            <option value="all">Todas</option><option value="open">Abiertas</option><option value="closed">Cerradas</option>
          </select>
        </label>
      </div>
      <p role="status" className="text-sm text-white/65">{visible?.length ?? 0} de {items.length} solicitudes</p>
      {visible?.length === 0 && <div className="rounded-xl border border-white/10 p-4 text-sm text-white/70">No hay solicitudes que coincidan con los filtros. <button type="button" onClick={() => { setQuery(''); setFilter('all'); }} className="min-h-11 font-semibold text-[#e3b653]">Limpiar filtros</button></div>}
    </div>}
    <ul className="space-y-4" aria-busy={loading}>
      {visible?.map(item => <li key={item.id} className="rounded-2xl border border-white/10 bg-[#101315] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><p className="text-xs uppercase tracking-widest text-[#e3b653]">{MODALITY[item.modality]}</p>
            <h2 className="mt-1 font-outfit text-lg font-semibold">{item.offeringLabel}</h2></div>
          <span className="rounded-full border border-white/15 px-3 py-1 text-xs font-semibold">{INTEREST_STATUS_LABEL[item.status]}</span>
        </div>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
          {item.shareTenths !== null && <div><dt className="text-white/60">Participación</dt><dd className="font-semibold">{(item.shareTenths / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %</dd></div>}
          {item.quotedAmountCop !== null && <div><dt className="text-white/60">Importe de referencia</dt><dd className="font-semibold">{formatCOP(item.quotedAmountCop)}</dd></div>}
          {item.termMonths !== null && <div><dt className="text-white/60">Plazo</dt><dd className="font-semibold">{item.termMonths} meses</dd></div>}
          <div><dt className="text-white/60">Registrada</dt><dd className="font-semibold">{fmt(item.createdAt)}</dd></div>
          <div><dt className="text-white/60">Última actualización</dt><dd className="font-semibold">{fmt(item.updatedAt)}</dd></div>
        </dl>
        {item.userNote && <p className="mt-3 rounded-xl bg-white/5 p-3 text-sm text-white/80"><span className="font-semibold">Nota de CTG One:</span> {item.userNote}</p>}
        <ol className="mt-3 space-y-1 border-l border-white/15 pl-4 text-xs text-white/65">
          {item.events.map(e => <li key={e.id}>{fmt(e.createdAt)} · {INTEREST_STATUS_LABEL[e.toStatus]}{e.note && <p className="mt-1 break-words text-white/80">{e.note}</p>}</li>)}
        </ol>
        {isOpenInterestStatus(item.status) && <button type="button" onClick={() => void withdraw(item.id)} disabled={busyId !== null || loading}
          className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-amber-200 disabled:opacity-50">{busyId === item.id ? 'Retirando…' : 'Retirar solicitud'}</button>}
      </li>)}
    </ul>
  </section>;
}

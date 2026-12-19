'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { INTEREST_STATUS_LABEL, isOpenInterestStatus, type InterestRequestView } from '@/lib/investment/interest-requests';
import { formatCOP } from '@/lib/investment/interest-format';

const fmt = (v: string) => new Date(v).toLocaleString('es-CO', { timeZone: 'America/Bogota' });
const MODALITY: Record<string, string> = { acciones: 'Acciones', franquicias: 'Franquicia', financiamiento: 'Financiamiento privado' };

export function InterestRequestsList({ ownerId }: { ownerId: string }) {
  const [items, setItems] = useState<InterestRequestView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch('/api/dashboard/investment-interests', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || data.ownerId !== ownerId || !Array.isArray(data.requests)) throw new Error('invalid');
      setItems(data.requests);
    } catch { setError('No fue posible consultar tus solicitudes. Intenta de nuevo.'); }
  }, [ownerId]);
  useEffect(() => { void load(); }, [load]);

  async function withdraw(id: string) {
    if (!window.confirm('¿Retirar esta solicitud? Podrás registrar otra más adelante.')) return;
    setBusyId(id); setError(null);
    try {
      const response = await fetch('/api/dashboard/investment-interests', {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'withdraw' }),
      });
      if (!response.ok) throw new Error('failed');
      await load();
    } catch { setError('No fue posible retirar la solicitud.'); }
    finally { setBusyId(null); }
  }

  return <section aria-labelledby="interest-title">
    <h1 id="interest-title" className="font-outfit text-3xl font-semibold sm:text-4xl">Mis solicitudes de inversión</h1>
    <p className="mt-2 text-sm text-white/70">Sigue el estado de las solicitudes que registraste. Son solicitudes de información sin compromiso: no implican cobros, reservas ni contratos.</p>
    <div className="mt-4 flex justify-end">
      <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]"><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
    </div>
    {error && <p role="alert" className="rounded-xl border border-amber-400/30 p-4 text-sm text-amber-200">{error}</p>}
    {!items && !error && <p role="status" className="text-sm text-white/65">Consultando solicitudes…</p>}
    {items && items.length === 0 && <div className="rounded-2xl border border-white/10 bg-[#101315] p-5">
      <p className="text-white/70">Aún no has registrado solicitudes.</p>
      <Link href="/dashboard/invertir" prefetch={false} className="mt-3 inline-flex min-h-11 items-center gap-2 text-[#e3b653]">Explorar modalidades <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>}
    <ul className="space-y-4">
      {items?.map(item => <li key={item.id} className="rounded-2xl border border-white/10 bg-[#101315] p-5">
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
        </dl>
        {item.userNote && <p className="mt-3 rounded-xl bg-white/5 p-3 text-sm text-white/80"><span className="font-semibold">Nota de CTG One:</span> {item.userNote}</p>}
        <ol className="mt-3 space-y-1 border-l border-white/15 pl-4 text-xs text-white/65">
          {item.events.map(e => <li key={e.id}>{fmt(e.createdAt)} · {INTEREST_STATUS_LABEL[e.toStatus]}</li>)}
        </ol>
        {isOpenInterestStatus(item.status) && <button type="button" onClick={() => void withdraw(item.id)} disabled={busyId === item.id}
          className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-amber-200 disabled:opacity-50">Retirar solicitud</button>}
      </li>)}
    </ul>
  </section>;
}

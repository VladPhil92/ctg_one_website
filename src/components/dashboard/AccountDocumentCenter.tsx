'use client';

import { useEffect, useState } from 'react';
import { FileCheck2, FileText, RefreshCw } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isDocumentKind, type AccountDocument, type DocumentKind } from '@/lib/account/document-center';

const labels: Record<DocumentKind, string> = {
  payment_proof: 'Comprobante enviado',
  payment_receipt: 'Recibo de pago conciliado',
  contract_reference: 'Referencia de contrato',
};
const statuses: Record<string, string> = {
  AWAITING_PAYMENT: 'Pendiente de pago', PENDING_BANK_VERIFICATION: 'En verificación',
  PAYMENT_SUBMITTED: 'Pago enviado', PAYMENT_VERIFIED: 'Pago verificado',
  ALLOCATED: 'Asignada', REJECTED: 'Rechazada', CANCELLED: 'Cancelada', EXPIRED: 'Vencida',
};

function isDocument(value: unknown): value is AccountDocument {
  if (!value || typeof value !== 'object') return false;
  const d = value as AccountDocument;
  return typeof d.id === 'string' && typeof d.orderId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.orderId) &&
    typeof d.kind === 'string' && isDocumentKind(d.kind) && typeof d.date === 'string' &&
    Number.isFinite(Date.parse(d.date)) && typeof d.status === 'string' &&
    (d.reference === null || typeof d.reference === 'string');
}

type View = { owner: string; documents: AccountDocument[]; nextPage: number | null; error: boolean; loading: boolean };

export function AccountDocumentCenter({ ownerId }: { ownerId: string }) {
  const { userId } = useAuth();
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<'all' | DocumentKind>('all');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    if (!userId || userId !== ownerId) return;
    const controller = new AbortController();
    setView(previous => ({
      owner: userId, documents: page && previous?.owner === userId ? previous.documents : [],
      nextPage: null, error: false, loading: true,
    }));
    void (async () => {
      try {
        const response = await fetch(`/api/dashboard/documents?page=${page}`, {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok || data.ownerId !== userId || !Array.isArray(data.documents) ||
            !data.documents.every(isDocument) ||
            !(data.nextPage === null || (Number.isInteger(data.nextPage) && data.nextPage === page + 1))) throw new Error();
        if (!controller.signal.aborted) setView(previous => ({
          owner: userId,
          documents: [...new Map([...(page && previous?.owner === userId ? previous.documents : []), ...data.documents]
            .map((item: AccountDocument) => [item.id, item] as const)).values()],
          nextPage: data.nextPage, error: false, loading: false,
        }));
      } catch {
        if (!controller.signal.aborted) setView(previous => ({
          owner: userId, documents: previous?.owner === userId ? previous.documents : [],
          nextPage: null, error: true, loading: false,
        }));
      }
    })();
    return () => controller.abort();
  }, [ownerId, userId, page, attempt]);

  const current = userId === ownerId && view?.owner === userId ? view : null;
  const normalized = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const visible = (current?.documents ?? []).filter(d =>
    (filter === 'all' || d.kind === filter) &&
    normalized(`${labels[d.kind]} ${d.reference ?? ''} ${d.orderId} ${statuses[d.status] ?? d.status}`).includes(normalized(query.trim())));

  return <section aria-labelledby="documents-title" className="space-y-6">
    <header>
      <p className="text-xs font-semibold uppercase tracking-widest text-[#e3b653]">CTG One</p>
      <h1 id="documents-title" className="mt-2 font-outfit text-4xl font-semibold">Mis documentos</h1>
      <p className="mt-2 text-white/70">Consulta los comprobantes, recibos conciliados y referencias de contrato de tus inversiones.</p>
    </header>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-2 text-sm">Tipo de documento
        <select value={filter} onChange={e => setFilter(e.target.value as 'all' | DocumentKind)}
          className="min-h-11 rounded-xl border border-white/20 bg-[#101315] px-3">
          <option value="all">Todos</option>
          {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="grid gap-2 text-sm">Buscar en documentos cargados
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Referencia o pedido"
          className="min-h-11 rounded-xl border border-white/20 bg-[#101315] px-3" />
      </label>
    </div>
    {!current || current.loading ? <p role="status">Consultando documentos…</p> : null}
    {current?.error && <div role="alert" className="rounded-xl border border-amber-400/40 p-4">
      No fue posible consultar los documentos.
      <button type="button" onClick={() => setAttempt(n => n + 1)} className="ml-3 inline-flex min-h-11 items-center gap-2 text-[#e3b653]"><RefreshCw size={16} /> Reintentar</button>
    </div>}
    {current && !current.loading && !current.error && !visible.length && <p role="status" className="text-white/65">
      {current.documents.length ? 'No hay coincidencias entre los documentos cargados.' : 'Aún no hay documentos disponibles.'}
    </p>}
    <ul className="grid gap-3">
      {visible.map(d => <li key={d.id} className="rounded-2xl border border-white/10 bg-[#101315] p-5">
        <div className="flex items-start gap-3">
          {d.kind === 'payment_receipt' ? <FileCheck2 className="text-[#e3b653]" aria-hidden="true" /> : <FileText className="text-[#e3b653]" aria-hidden="true" />}
          <div className="min-w-0">
            <h2 className="font-semibold">{labels[d.kind]}</h2>
            <p className="mt-1 text-sm text-white/65">{new Date(d.date).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })} · {statuses[d.status] ?? 'Estado disponible en el pedido'}</p>
            <p className="mt-1 break-all text-xs text-white/55">Pedido {d.orderId}</p>
            {d.reference && <p className="mt-1 break-all text-sm">Referencia {d.reference}</p>}
            {d.kind === 'payment_proof' && <a href={`/api/dashboard/documents/${d.orderId}/proof`} target="_blank" rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#e3b653] underline">Abrir comprobante (nueva pestaña)</a>}
            {d.kind === 'contract_reference' && <p className="mt-2 text-xs text-white/60">Referencia registrada. El archivo del contrato aún no está disponible aquí.</p>}
            {d.kind === 'payment_receipt' && <p className="mt-2 text-xs text-white/60">Registro de conciliación. Este resumen no sustituye un comprobante fiscal.</p>}
          </div>
        </div>
      </li>)}
    </ul>
    {current && !current.loading && !current.error && current.nextPage !== null &&
      <button type="button" onClick={() => setPage(current.nextPage!)} className="min-h-11 rounded-xl border border-[#e3b653]/50 px-4 text-[#e3b653]">Cargar más pedidos</button>}
  </section>;
}

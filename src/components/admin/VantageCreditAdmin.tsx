'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ClipboardList, Clock3, FileCheck2, RefreshCw, ShieldCheck } from 'lucide-react';
import { VANTAGE_DOCUMENT_KINDS, VANTAGE_DOCUMENT_LABELS, formatCop, type VantageDocumentKind } from '@/lib/credit/vantage-credit';
import {
  VANTAGE_STATUS_LABELS, VANTAGE_REQUEST_STATUSES, isVantageOpen,
  type VantageRequestStatus, type VantageQueueState, type VantageQueueProfile,
} from '@/lib/credit/vantage-operations';

import { VantageProviderTracking } from '@/components/admin/VantageProviderTracking';
import { VantageOperationsOverview } from '@/components/admin/VantageOperationsOverview';
import { VantageIntegrationPreflight } from '@/components/admin/VantageIntegrationPreflight';
import { VantageExternalIncidents, VantageIncidentOverview } from '@/components/admin/VantageExternalIncidents';
import type { VantageIncidentSnapshot } from '@/lib/credit/vantage-incidents';
import { VantageCorrectionPanel } from '@/components/admin/VantageCorrectionPanel';
import { hasUnresolvedCorrections, type VantageCorrection } from '@/lib/credit/vantage-corrections';
import type { VantagePreflight } from '@/lib/credit/vantage-integration';
import type { VantageOperationsSnapshot } from '@/lib/credit/vantage-monitoring';
import { VantageOutcomeOverview, VantageOutcomeReview } from '@/components/admin/VantageOutcomeReconciliation';
import { VantagePilotReadiness } from '@/components/admin/VantagePilotReadiness';
import type { PilotReadiness } from '@/lib/credit/vantage-pilot-readiness';
import type { OutcomeSnapshot } from '@/lib/credit/vantage-reconciliation';
import type { ProviderAdminEvent } from '@/lib/credit/vantage-provider';

type Settings = { enabled: boolean; reason: string | null; updated_at: string };
type Doc = { id: string; request_id: string; kind: VantageDocumentKind; revision: number };
type Req = {
  id: string; full_name: string; profile_kind: string; entity: string; appointed_by_contest: boolean | null; has_other_credits: boolean;
  requested_amount_cop: number; contact_phone: string; status: VantageRequestStatus; study_reference: string | null;
  decision_note: string | null; created_at: string; updated_at: string; decided_at: string | null;
};
type Data = { settings: Settings; requests: Req[]; documents: Doc[]; corrections: VantageCorrection[]; incidentSnapshot: VantageIncidentSnapshot | null; outcomeSnapshot: OutcomeSnapshot | null; pilotReadiness: PilotReadiness | null; providerEvents: ProviderAdminEvent[]; operations: VantageOperationsSnapshot | null; preflights: VantagePreflight[] | null; counts: Record<VantageRequestStatus, number>; pagination: { page: number; pageSize: number; total: number } };
type Action = { type: 'settings'; enabled: boolean } | { type: 'decide'; request: Req; status: 'IN_STUDY' | 'APPROVED' | 'REJECTED' };
const queueLabel: Record<VantageQueueState, string> = { OPEN: 'Abiertas', CLOSED: 'Cerradas', ...VANTAGE_STATUS_LABELS };
const btn = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 px-4 text-sm disabled:opacity-40';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-40';
const field = 'mt-1 block w-full min-w-0 rounded-xl border border-white/15 bg-[#111720] p-3 text-sm text-white';
const date = (value: string) => new Date(value).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' });
const badge: Record<VantageRequestStatus, string> = {
  REQUESTED: 'border-sky-400/30 text-sky-200 bg-sky-400/10',
  IN_STUDY: 'border-amber-400/30 text-amber-200 bg-amber-400/10',
  APPROVED: 'border-emerald-400/30 text-emerald-200 bg-emerald-400/10',
  REJECTED: 'border-rose-400/30 text-rose-200 bg-rose-400/10',
  CANCELLED: 'border-white/15 text-white/70 bg-white/5',
};

/** Superadmin: paginated operational queue. State changes still go through the audited SQL functions. */
export function VantageCreditAdmin() {
  const [data, setData] = useState<Data | null>(null);
  const [status, setStatus] = useState<VantageQueueState>('OPEN');
  const [profile, setProfile] = useState<VantageQueueProfile>('ALL');
  const [selectedRequest, setSelectedRequest] = useState<string | null>(null);
  const queueRef = useRef<HTMLElement>(null);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (action && element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, [action]);

  useEffect(() => {
    const ctrl = new AbortController();
    async function read() {
      setLoading(true); setFailed(false);
      try {
        const query = new URLSearchParams({ state: status, profile, page: String(page) });
        if (selectedRequest) query.set('requestId', selectedRequest);
        const res = await fetch('/api/admin/vantage-credit?' + query, { credentials: 'same-origin', cache: 'no-store', signal: ctrl.signal });
        if (res.status === 409 && page > 1 && !ctrl.signal.aborted) { setPage(1); return; }
        if (!res.ok) throw new Error('read');
        const result: Data = await res.json();
        if (!ctrl.signal.aborted) { setData(result); setLoading(false); }
      } catch {
        if (!ctrl.signal.aborted) { setData(null); setFailed(true); setLoading(false); }
      }
    }
    void read();
    return () => ctrl.abort();
  }, [status, profile, page, refresh, selectedRequest]);

  const reload = () => { setLoading(true); setRefresh(n => n + 1); };
  const filter = (state: VantageQueueState, kind: VantageQueueProfile = profile) => {
    setAction(null);
    if (state !== status || kind !== profile || page !== 1 || selectedRequest) setLoading(true);
    setSelectedRequest(null);
    setStatus(state); setProfile(kind); setPage(1);
  };
  function openPriority(alert: Pick<VantageOperationsSnapshot['alerts'][number], 'requestId' | 'status'>) {
    setAction(null);
    setLoading(true); setSelectedRequest(alert.requestId);
    setStatus(alert.status); setProfile('ALL'); setPage(1); setRefresh(n => n + 1);
    queueRef.current?.scrollIntoView({ block: 'start' });
  }
  function begin(value: Action) {
    setAction(value); setNote(''); setReference(value.type === 'decide' ? value.request.study_reference ?? '' : ''); setMsg(null);
  }
  const requiresNote = action?.type === 'settings' || action?.status !== 'IN_STUDY';
  async function submit() {
    if (!action || pending.current || (requiresNote && note.trim().length < 10)) return;
    pending.current = true; setBusy(true); setMsg(null);
    const body = action.type === 'settings' ? { action: 'settings', enabled: action.enabled, note: note.trim() }
      : { action: 'decide', id: action.request.id, status: action.status, note: note.trim(), studyReference: reference.trim() };
    try {
      const res = await fetch('/api/admin/vantage-credit', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.ok) {
        setMsg('Cambio registrado.'); setAction(null); reload();
      } else if (res.status === 409) {
        setMsg('El expediente cambió. Consulta su estado actualizado antes de continuar.'); setAction(null); reload();
      } else setMsg('No se pudo confirmar el cambio. Revisa la sesión y los datos e inténtalo de nuevo.');
    } catch {
      setMsg('Se interrumpió la conexión. Consulta el expediente actualizado antes de repetir la acción.');
      setAction(null); reload();
    } finally { pending.current = false; setBusy(false); }
  }
  async function viewDocument(id: string) {
    // Open synchronously to avoid popup blockers; the URL is obtained only through the audited endpoint.
    const tab = window.open('about:blank', '_blank');
    if (!tab) { setMsg('Permite abrir una pestaña nueva para consultar el documento.'); return; }
    tab.opener = null;
    try {
      const res = await fetch(`/api/admin/vantage-credit/documents/${id}`, { credentials: 'same-origin', cache: 'no-store' });
      const result = await res.json();
      if (!res.ok || !result.url) throw new Error('document');
      tab.location.replace(result.url);
    } catch { tab.close(); setMsg('No se pudo abrir el documento privado.'); }
  }

  const totalPages = Math.max(1, Math.ceil((data?.pagination.total ?? 0) / (data?.pagination.pageSize ?? 20)));
  const controlsDisabled = busy || loading;
  return (
    <div className="space-y-6 text-white">
      <section className="rounded-2xl border border-[#e3b653]/20 bg-[#111720] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold text-[#e3b653]"><ShieldCheck size={16} aria-hidden="true" /> Operación protegida · Superadmin</p>
            <h2 className="mt-2 text-xl font-semibold">Bandeja de estudios</h2>
            <p className="mt-2 max-w-3xl text-sm text-white/65">CTG One registra y estudia solicitudes; Vantage otorga y desembolsa directamente al cliente. Este panel registra constancias externas; no ejecuta desembolsos ni movimientos de dinero.</p>
          </div>
          {data && <span className={`rounded-full border px-3 py-1 text-sm ${data.settings.enabled ? 'border-emerald-400/30 text-emerald-200' : 'border-white/20 text-white/65'}`}>{data.settings.enabled ? 'Solicitudes activas' : 'Nuevas solicitudes pausadas'}</span>}
        </div>
        {data && <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" className={btn} disabled={controlsDisabled} onClick={() => begin({ type: 'settings', enabled: !data.settings.enabled })}>{data.settings.enabled ? 'Pausar solicitudes' : 'Encender solicitudes'}</button>
          <span className="text-xs text-white/55">Actualizado: {date(data.settings.updated_at)} · Retención: 1 año desde la solicitud.</span>
        </div>}
      </section>
      {msg && <p role="status" className="rounded-xl border border-[#e3b653]/30 p-3 text-sm text-[#f0c668]">{msg}</p>}
      <section className="rounded-2xl border border-[#e3b653]/20 bg-[#111720] p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-[#f0c668]">Radicación manual en Vantage · Control previo</h2>
        <p className="mt-1 text-sm text-white/70">Vantage opera mediante su portal autorizado o gestión manual. Registra la preparación y completa la revisión humana de calidad del expediente; después realiza la gestión en Vantage y registra su constancia en Seguimiento externo. No hay envío automático.</p>
      </section>
      {data && <VantagePilotReadiness key={(data.pilotReadiness?.fingerprint ?? "unavailable")+":"+(data.pilotReadiness?.acceptance.id ?? "none")} snapshot={data.pilotReadiness ?? null} disabled={controlsDisabled} onChanged={reload} />}
      {data && <VantageOperationsOverview snapshot={data.operations} disabled={controlsDisabled} onOpen={openPriority} />}
      {data && <VantageOutcomeOverview snapshot={data.outcomeSnapshot ?? null} disabled={controlsDisabled} onOpen={requestId=>openPriority({requestId,status:'APPROVED'})} />}
      {data && <VantageIncidentOverview snapshot={data.incidentSnapshot ?? null} disabled={controlsDisabled} onOpen={requestId=>openPriority({requestId,status:'APPROVED'})}/>}
      {data && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {VANTAGE_REQUEST_STATUSES.map(s => <button key={s} type="button" aria-pressed={status === s} disabled={controlsDisabled}
          onClick={() => filter(s, 'ALL')} className={`min-w-0 rounded-2xl border p-4 text-left hover:border-[#e3b653]/50 ${status === s ? 'border-[#e3b653] bg-[#e3b653]/10' : 'border-white/10 bg-[#111720]'}`}>
          <span className="block text-xs font-medium text-white/65">{VANTAGE_STATUS_LABELS[s]}</span>
          <strong className="mt-2 block text-2xl tabular-nums text-[#f0c668]">{data.counts[s]}</strong>
        </button>)}
      </div>}
      <section ref={queueRef} className="scroll-mt-24 space-y-4 rounded-2xl border border-white/10 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><ClipboardList size={20} aria-hidden="true" /> Expedientes</h2>
          <button type="button" className={btn} disabled={controlsDisabled} onClick={reload}><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-white/70">Estado
            <select className={field} value={status} disabled={busy} onChange={e => filter(e.target.value as VantageQueueState)}>
              {(['OPEN', 'CLOSED', ...VANTAGE_REQUEST_STATUSES] as const).map(s => <option key={s} value={s}>{queueLabel[s]}</option>)}
            </select>
          </label>
          <label className="text-xs text-white/70">Perfil
            <select className={field} value={profile} disabled={busy} onChange={e => filter(status, e.target.value as VantageQueueProfile)}>
              <option value="ALL">Todos</option><option value="PENSIONADO">Pensionados</option><option value="DOCENTE">Docentes</option>
            </select>
          </label>
        </div>
        {selectedRequest && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e3b653]/30 p-3 text-sm">
          <span>Expediente prioritario {selectedRequest.slice(0, 8).toUpperCase()}</span>
          <button type="button" className={btn} disabled={busy} onClick={() => filter('OPEN', 'ALL')}>Volver a todos los expedientes</button>
        </div>}
        {loading && <p role="status" className="text-sm text-white/60">Consultando expedientes…</p>}
        {failed && <div role="alert" className="text-sm text-white/75">No se pudo consultar la bandeja. <button type="button" className={btn} onClick={reload}>Reintentar</button></div>}
        {!loading && data && <>
          <p className="text-sm text-white/60">{data.pagination.total} {selectedRequest ? 'expediente seleccionado' : 'expedientes según filtros'} · {isVantageOpen(status) || status === 'OPEN' ? 'Más antiguos primero' : 'Más recientes primero'}</p>
          {data.requests.length === 0 && <p className="rounded-xl border border-white/10 p-5 text-sm text-white/65">No hay expedientes en esta página.</p>}
          {data.requests.map(r => {
            const docs = data.documents.filter(d => d.request_id === r.id);
            const corrections = data.corrections?.filter(c => c.requestId === r.id) ?? [];
            return <article key={r.id} className="min-w-0 rounded-2xl border border-white/10 bg-[#111720] p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#e3b653]">Solicitud {r.id.slice(0, 8).toUpperCase()}</p>
                  <h3 className="mt-1 break-words text-lg font-semibold">{r.full_name}</h3>
                  <p className="mt-1 text-sm text-white/65">{r.profile_kind === 'PENSIONADO' ? 'Pensionado' : 'Docente'} · {r.entity}</p>
                </div>
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${badge[r.status]}`}>{VANTAGE_STATUS_LABELS[r.status]}</span>
              </div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
                <div><dt className="text-xs text-white/55">Monto solicitado</dt><dd className="font-semibold text-[#f0c668]">{formatCop(r.requested_amount_cop)}</dd></div>
                <div><dt className="text-xs text-white/55">Celular</dt><dd>{r.contact_phone}</dd></div>
                <div><dt className="text-xs text-white/55">Compra de cartera</dt><dd>{r.has_other_credits ? 'Solicitada' : 'No solicitada'}</dd></div>
                <div><dt className="text-xs text-white/55">Recibida</dt><dd>{date(r.created_at)}</dd></div>
                <div><dt className="text-xs text-white/55">Último cambio</dt><dd>{date(r.updated_at)}</dd></div>
                <div><dt className="text-xs text-white/55">Referencia del estudio</dt><dd className="break-all">{r.study_reference ?? 'Sin referencia'}</dd></div>
              </dl>
              {r.decided_at && <p className="mt-3 text-xs text-white/60">Resultado registrado el {date(r.decided_at)}</p>}
              {r.decision_note && <p className="mt-3 break-words rounded-lg bg-black/20 p-3 text-sm text-white/75"><strong>Nota interna:</strong> {r.decision_note}</p>}
              <div className="mt-4 border-t border-white/10 pt-4">
                <h4 className="flex items-center gap-2 text-sm font-semibold"><FileCheck2 size={18} aria-hidden="true" /> Documentos privados · {new Set(docs.map(d => d.kind)).size} de 5</h4>
                <div className="mt-2 flex flex-wrap gap-2">
                  {VANTAGE_DOCUMENT_KINDS.map(kind => {
                    const doc = docs.find(d => d.kind === kind);
                    return <button key={kind} type="button" className={btn} disabled={!doc || busy}
                      onClick={() => { if (doc) void viewDocument(doc.id); }}>{doc ? 'Ver: ' : 'No disponible: '}{VANTAGE_DOCUMENT_LABELS[kind]}{doc?.revision ? ' · v'+doc.revision : ''}</button>;
                  })}
                </div>
              </div>
              <VantageCorrectionPanel requestId={r.id} rows={corrections} open={isVantageOpen(r.status)} disabled={controlsDisabled} onChanged={reload} onView={id=>void viewDocument(id)} />
              {r.status === 'APPROVED' && <VantageIntegrationPreflight preflight={data.preflights?.find(p => p.requestId === r.id)} disabled={controlsDisabled} onChanged={reload} />}
              {r.status === 'APPROVED' && <VantageProviderTracking requestId={r.id} history={data.providerEvents.filter(e => e.request_id === r.id)} disabled={busy} onChanged={reload} />}
              {r.status === 'APPROVED' && <VantageOutcomeReview key={r.id+':'+(data.outcomeSnapshot?.rows.find(x=>x.requestId===r.id)?.providerVersion??0)+':'+(data.outcomeSnapshot?.rows.find(x=>x.requestId===r.id)?.revision??0)} row={data.outcomeSnapshot?.rows.find(x=>x.requestId===r.id)??null} history={data.providerEvents.filter(e=>e.request_id===r.id)} disabled={controlsDisabled} onChanged={reload}/>}
              {r.status === 'APPROVED' && data.incidentSnapshot && <VantageExternalIncidents requestId={r.id} rows={data.incidentSnapshot.incidents.filter(i=>i.requestId===r.id)} history={data.providerEvents.filter(e=>e.request_id===r.id)} disabled={controlsDisabled} onChanged={reload}/>}
              {isVantageOpen(r.status) && hasUnresolvedCorrections(corrections) && <p className="mt-3 text-xs text-amber-200">Resuelve los requerimientos documentales antes de aprobar el estudio.</p>}
              {isVantageOpen(r.status) && <div className="mt-4 flex flex-wrap gap-2">
                {r.status === 'REQUESTED' && <button type="button" className={primary} disabled={busy} onClick={() => begin({ type: 'decide', request: r, status: 'IN_STUDY' })}><Clock3 size={16} aria-hidden="true" /> Pasar a estudio</button>}
                <button type="button" className={btn} disabled={busy || hasUnresolvedCorrections(corrections)} onClick={() => begin({ type: 'decide', request: r, status: 'APPROVED' })}>Registrar aprobación del estudio</button>
                <button type="button" className={btn} disabled={busy} onClick={() => begin({ type: 'decide', request: r, status: 'REJECTED' })}>Registrar no aprobación</button>
              </div>}
            </article>;
          })}
          <nav aria-label="Paginación de expedientes" className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={btn} disabled={page <= 1 || busy} onClick={() => { setAction(null); setLoading(true); setPage(n => n - 1); }}><ArrowLeft size={16} aria-hidden="true" /> Anterior</button>
            <span className="text-sm text-white/65">Página {page} de {totalPages}</span>
            <button type="button" className={btn} disabled={page >= totalPages || busy} onClick={() => { setAction(null); setLoading(true); setPage(n => n + 1); }}>Siguiente <ArrowRight size={16} aria-hidden="true" /></button>
          </nav>
        </>}
      </section>
      {action && <dialog ref={dialog} aria-labelledby="vantage-action-title" className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-[#e3b653]/30 bg-[#111720] text-white shadow-2xl backdrop:bg-black/80"
        onCancel={e => { e.preventDefault(); if (!busy) setAction(null); }}>
        <form className="space-y-4 p-5" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <h2 id="vantage-action-title" className="text-xl font-semibold">{action.type === 'settings' ? (action.enabled ? 'Encender solicitudes' : 'Pausar solicitudes') : VANTAGE_STATUS_LABELS[action.status]}</h2>
          {action.type === 'decide' ? <>
            <p className="text-sm text-white/70">Solicitud {action.request.id.slice(0, 8).toUpperCase()} · {action.request.full_name}. El resultado del estudio no confirma una aprobación externa ni un desembolso.</p>
            <label className="block text-sm">Referencia del estudio (opcional)
              <input className={field} maxLength={120} value={reference} onChange={e => setReference(e.target.value)} disabled={busy} placeholder="Referencia asignada por Vantage, si existe" /></label>
          </> : <p className="text-sm text-white/70">Pausar impide recibir nuevas solicitudes; los expedientes existentes se conservan y siguen disponibles.</p>}
          <label className="block text-sm">{action.type === 'settings' ? 'Motivo del cambio' : 'Nota interna del estudio'} {requiresNote ? '(mínimo 10 caracteres)' : '(opcional)'}
            <textarea className={field} rows={4} maxLength={500} required={requiresNote} minLength={requiresNote ? 10 : undefined} value={note} onChange={e => setNote(e.target.value)} disabled={busy} />
          </label>
          {msg && <p role="status" className="text-sm text-[#f0c668]">{msg}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={btn} disabled={busy} onClick={() => setAction(null)}>Cancelar</button>
            <button type="submit" className={primary} disabled={busy || (requiresNote && note.trim().length < 10)}>{busy ? 'Guardando…' : 'Confirmar cambio'}</button>
          </div>
        </form>
      </dialog>}
    </div>
  );
}

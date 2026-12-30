'use client';

import { useCallback, useEffect, useState } from 'react';

import { VANTAGE_DOCUMENT_LABELS, formatCop, type VantageDocumentKind } from '@/lib/credit/vantage-credit';

type Settings = { enabled: boolean; reason: string | null };
type Doc = { id: string; request_id: string; kind: VantageDocumentKind };
type Req = {
  id: string; full_name: string; profile_kind: string; entity: string; appointed_by_contest: boolean | null; has_other_credits: boolean;
  requested_amount_cop: number; contact_phone: string; status: string; study_reference: string | null; created_at: string;
};

/** Superadmin: interruptor y cola de solicitudes de estudio. Apagado por defecto. */
export function VantageCreditAdmin() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [requests, setRequests] = useState<Req[]>([]);
  const [documents, setDocuments] = useState<Doc[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/vantage-credit', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      const d = await res.json();
      setSettings(d.settings); setRequests(d.requests); setDocuments(d.documents ?? []);
    } catch { setMsg('No se pudo cargar Crédito Vantage (solo superadmin).'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/admin/vantage-credit', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setMsg(res.ok ? 'Guardado.' : `La acción falló${data.error ? `: ${data.error}` : ''}.`);
    await load();
  }
  async function viewDocument(id: string) {
    const res = await fetch(`/api/admin/vantage-credit/documents/${id}`, { credentials: 'same-origin', cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.url) window.open(data.url, '_blank', 'noopener,noreferrer'); else setMsg('No se pudo abrir el documento.');
  }
  const ask = (label: string) => window.prompt(label)?.trim() || null;

  return (
    <div className="space-y-6 text-white">
      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Solicitudes en línea · {settings?.enabled ? 'ENCENDIDO' : 'APAGADO'}</h2>
        <p className="mt-1 text-xs text-white/60">Registra solicitudes de estudio de Crédito Vantage. No mueve dinero ni registra desembolsos: Vantage desembolsa en la cuenta de pagaduría del cliente y cobra por libranza. Los datos y documentos se eliminan automáticamente 1 año después de la solicitud.</p>
        {msg && <p role="status" className="mt-2 text-sm text-[#f0c668]">{msg}</p>}
        <div className="mt-3 flex gap-3">
          <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]" onClick={() => { const r = ask('Motivo para encender (mínimo 10 caracteres)'); if (r) void post({ action: 'settings', enabled: true, note: r }); }}>Encender</button>
          <button type="button" className="min-h-11 rounded-xl border border-white/20 px-4 text-sm" onClick={() => void post({ action: 'settings', enabled: false, note: 'Apagado por superadmin' })}>Apagar</button>
        </div>
      </section>
      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold">Solicitudes</h2>
        <p className="mt-1 text-sm text-white/70">Aprobar el estudio no confirma un desembolso de Vantage.</p>
        {requests.length === 0 && <p className="mt-2 text-sm text-white/60">Aún no hay solicitudes.</p>}
        {requests.map((r) => (
          <div key={r.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-sm">
            <span>
              <strong className="block text-[#f0c668]">Solicitud {r.id.slice(0, 8).toUpperCase()}</strong>
              {r.full_name} · {formatCop(r.requested_amount_cop)} · {r.profile_kind === 'PENSIONADO' ? 'Pensionado' : 'Docente'} · {r.entity} · {r.status}
              {r.has_other_credits ? ' · compra de cartera' : ''} · cel. {r.contact_phone} · {new Date(r.created_at).toLocaleDateString('es-CO')}
              {r.study_reference ? ` · ref. ${r.study_reference}` : ''}
            </span>
            <span className="flex w-full flex-wrap gap-2">
              {documents.filter((d) => d.request_id === r.id).map((d) => (
                <button key={d.id} type="button" className="min-h-11 rounded-lg border border-white/15 px-3 text-xs" onClick={() => void viewDocument(d.id)}>Ver: {VANTAGE_DOCUMENT_LABELS[d.kind]}</button>
              ))}
            </span>
            <span className="flex gap-2">
              {r.status === 'REQUESTED' && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => { const ref = window.prompt('Referencia de Vantage (opcional, puede ir vacía)'); if (ref === null) return; void post({ action: 'decide', id: r.id, status: 'IN_STUDY', studyReference: ref.trim(), note: '' }); }}>Pasar a estudio</button>}
              {(r.status === 'REQUESTED' || r.status === 'IN_STUDY') && <>
                <button type="button" className="min-h-11 rounded-lg bg-[#e3b653] px-3 text-xs font-bold text-[#171207]" onClick={() => { const n = ask('Nota de aprobación del estudio (mín. 10 caracteres)'); if (n) void post({ action: 'decide', id: r.id, status: 'APPROVED', note: n }); }}>Aprobar estudio</button>
                <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => { const n = ask('Motivo (mín. 10 caracteres)'); if (n) void post({ action: 'decide', id: r.id, status: 'REJECTED', note: n }); }}>Rechazar</button>
              </>}
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}

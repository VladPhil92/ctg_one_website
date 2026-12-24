'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageUi';
import { useCallback, useEffect, useState } from 'react';
import { OFFERING_IDS, offeringLabel, UPDATE_KINDS, UPDATE_KIND_LABEL } from '@/lib/transparency/model';

type Update = { id: string; offering_id: string; kind: string; title: string; body: string; status: string };
type Comment = { id: string; update_id: string; author_label: string; body: string };
type Metric = { id: string; offering_id: string; label: string; value: number; unit: string; as_of: string; status: string };

async function act(body: Record<string, unknown>) {
  const res = await fetch('/api/admin/transparency', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return res.ok;
}
const field = 'mt-1 block w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white';

export default function AdminTransparencyPage() {
  const [data, setData] = useState<{ updates: Update[]; pendingComments: Comment[]; metrics: Metric[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offering, setOffering] = useState(OFFERING_IDS[0]);
  const [kind, setKind] = useState<string>('AVANCE');
  const [title, setTitle] = useState(''); const [body, setBody] = useState('');
  const [mLabel, setMLabel] = useState(''); const [mValue, setMValue] = useState(''); const [mUnit, setMUnit] = useState('');
  const [mDate, setMDate] = useState(new Date().toISOString().slice(0, 10));
  const [editU, setEditU] = useState<{ id: string; kind: string; title: string; body: string } | null>(null);
  const [editM, setEditM] = useState<{ id: string; label: string; value: string; unit: string; asOf: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/transparency', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      setData(await res.json()); setError(null);
    } catch { setError('No se pudo cargar (solo superadmin).'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (payload: Record<string, unknown>) => { setError((await act(payload)) ? null : 'La acción falló.'); await load(); };

  return (
    <div className="space-y-8 text-white">
      <AdminPageHeader href="/admin/transparencia" title="Transparencia de proyectos" description="Actualizaciones, comentarios e impacto visibles para quienes participan en cada proyecto." />
      {error && <p role="alert" className="text-amber-300">{error}</p>}

      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Nueva actualización</h2>
        <label className="mt-3 block text-xs">Proyecto
          <select className={field} value={offering} onChange={e => setOffering(e.target.value)}>{OFFERING_IDS.map(id => <option key={id} value={id}>{offeringLabel(id)}</option>)}</select></label>
        <label className="mt-3 block text-xs">Tipo
          <select className={field} value={kind} onChange={e => setKind(e.target.value)}>{UPDATE_KINDS.map(k => <option key={k} value={k}>{UPDATE_KIND_LABEL[k]}</option>)}</select></label>
        <label className="mt-3 block text-xs">Título<input className={field} value={title} maxLength={140} onChange={e => setTitle(e.target.value)} /></label>
        <label className="mt-3 block text-xs">Contenido<textarea className={field} rows={5} value={body} maxLength={4000} onChange={e => setBody(e.target.value)} /></label>
        <div className="mt-3 flex gap-3">
          <button type="button" className="min-h-11 rounded-xl border border-white/20 px-4 text-sm" onClick={() => void run({ action: 'create_update', offeringId: offering, kind, title, body }).then(() => { setTitle(''); setBody(''); })}>Guardar borrador</button>
          <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]" onClick={() => void run({ action: 'create_update', offeringId: offering, kind, title, body, publish: true }).then(() => { setTitle(''); setBody(''); })}>Publicar</button>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Comentarios por revisar ({data?.pendingComments.length ?? 0})</h2>
        {data?.pendingComments.map(c => (
          <div key={c.id} className="mt-3 rounded-xl border border-white/10 p-3 text-sm">
            <strong>{c.author_label}</strong><p className="mt-1 whitespace-pre-line text-white/80">{c.body}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" className="min-h-11 rounded-lg bg-[#e3b653] px-3 text-xs font-bold text-[#171207]" onClick={() => void run({ action: 'moderate_comment', id: c.id, status: 'APPROVED' })}>Aprobar</button>
              <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void run({ action: 'moderate_comment', id: c.id, status: 'HIDDEN' })}>Ocultar</button>
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Actualizaciones</h2>
        {data?.updates.map(u => (
          <div key={u.id} className="mt-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{u.title} · {offeringLabel(u.offering_id)} · <em>{u.status}</em></span>
              <span className="flex gap-2">
                <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => setEditU({ id: u.id, kind: u.kind, title: u.title, body: u.body })}>Editar</button>
                {u.status !== 'PUBLISHED' && <button type="button" className="min-h-11 rounded-lg bg-[#e3b653] px-3 text-xs font-bold text-[#171207]" onClick={() => void run({ action: 'set_update_status', id: u.id, status: 'PUBLISHED' })}>Publicar</button>}
                {u.status !== 'HIDDEN' && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void run({ action: 'set_update_status', id: u.id, status: 'HIDDEN' })}>Ocultar</button>}
              </span>
            </div>
            {editU?.id === u.id && <div className="mt-3 rounded-xl border border-[#e3b653]/30 p-4">
              <label className="block text-xs">Tipo
                <select className={field} value={editU.kind} onChange={e => setEditU({ ...editU, kind: e.target.value })}>{UPDATE_KINDS.map(k => <option key={k} value={k}>{UPDATE_KIND_LABEL[k]}</option>)}</select></label>
              <label className="mt-3 block text-xs">Título<input className={field} value={editU.title} maxLength={140} onChange={e => setEditU({ ...editU, title: e.target.value })} /></label>
              <label className="mt-3 block text-xs">Contenido<textarea className={field} rows={5} value={editU.body} maxLength={4000} onChange={e => setEditU({ ...editU, body: e.target.value })} /></label>
              <p className="mt-2 text-xs text-white/60">Los cambios se ven de inmediato si la novedad está publicada.</p>
              <div className="mt-3 flex gap-3">
                <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]" onClick={() => void run({ action: 'edit_update', ...editU }).then(() => setEditU(null))}>Guardar cambios</button>
                <button type="button" className="min-h-11 rounded-xl border border-white/20 px-4 text-sm" onClick={() => setEditU(null)}>Cancelar</button>
              </div>
            </div>}
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Tablero de impacto</h2>
        <p className="mt-1 text-xs text-white/60">Solo cifras verificadas en registros operativos, con fecha de corte. No se calculan automáticamente.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs">Proyecto<select className={field} value={offering} onChange={e => setOffering(e.target.value)}>{OFFERING_IDS.map(id => <option key={id} value={id}>{offeringLabel(id)}</option>)}</select></label>
          <label className="text-xs">Indicador<input className={field} value={mLabel} maxLength={80} onChange={e => setMLabel(e.target.value)} placeholder="Empleos generados" /></label>
          <label className="text-xs">Valor (entero)<input className={field} inputMode="numeric" value={mValue} onChange={e => setMValue(e.target.value.replace(/\D/g, ''))} /></label>
          <label className="text-xs">Unidad<input className={field} value={mUnit} maxLength={24} onChange={e => setMUnit(e.target.value)} placeholder="personas" /></label>
          <label className="text-xs">Fecha de corte<input type="date" className={field} value={mDate} onChange={e => setMDate(e.target.value)} /></label>
        </div>
        <button type="button" className="mt-3 min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]"
          onClick={() => void run({ action: 'create_metric', offeringId: offering, label: mLabel, value: Number(mValue), unit: mUnit, asOf: mDate, publish: true }).then(() => { setMLabel(''); setMValue(''); })}>Publicar indicador</button>
        {data?.metrics.map(m => (
          <div key={m.id} className="mt-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{m.label}: {m.value.toLocaleString('es-CO')} {m.unit} · {offeringLabel(m.offering_id)} · al {m.as_of} · <em>{m.status}</em></span>
              <span className="flex gap-2">
                <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => setEditM({ id: m.id, label: m.label, value: String(m.value), unit: m.unit, asOf: m.as_of })}>Editar</button>
                {m.status !== 'HIDDEN' && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void run({ action: 'set_metric_status', id: m.id, status: 'HIDDEN' })}>Ocultar</button>}
              </span>
            </div>
            {editM?.id === m.id && <div className="mt-3 grid gap-3 rounded-xl border border-[#e3b653]/30 p-4 sm:grid-cols-2">
              <label className="text-xs">Indicador<input className={field} value={editM.label} maxLength={80} onChange={e => setEditM({ ...editM, label: e.target.value })} /></label>
              <label className="text-xs">Valor (entero)<input className={field} inputMode="numeric" value={editM.value} onChange={e => setEditM({ ...editM, value: e.target.value.replace(/\D/g, '') })} /></label>
              <label className="text-xs">Unidad<input className={field} value={editM.unit} maxLength={24} onChange={e => setEditM({ ...editM, unit: e.target.value })} /></label>
              <label className="text-xs">Fecha de corte<input type="date" className={field} value={editM.asOf} onChange={e => setEditM({ ...editM, asOf: e.target.value })} /></label>
              <div className="flex gap-3 sm:col-span-2">
                <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]" onClick={() => void run({ action: 'edit_metric', id: editM.id, label: editM.label, value: Number(editM.value), unit: editM.unit, asOf: editM.asOf }).then(() => setEditM(null))}>Guardar cambios</button>
                <button type="button" className="min-h-11 rounded-xl border border-white/20 px-4 text-sm" onClick={() => setEditM(null)}>Cancelar</button>
              </div>
            </div>}
          </div>
        ))}
      </section>
    </div>
  );
}

'use client';

import { AdminPageHeader, AdminPanel, EmptyState, ErrorNotice, Field, StatusChip, btn, type Tone } from '@/components/admin/AdminPageUi';
import { useCallback, useEffect, useState } from 'react';
import { OFFERING_IDS, offeringLabel, UPDATE_KINDS, UPDATE_KIND_LABEL } from '@/lib/transparency/model';

type Update = { id: string; offering_id: string; kind: string; title: string; body: string; status: string };
type Comment = { id: string; update_id: string; author_label: string; body: string };
type Metric = { id: string; offering_id: string; label: string; value: number; unit: string; as_of: string; status: string };

async function act(body: Record<string, unknown>) {
  const res = await fetch('/api/admin/transparency', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return res.ok;
}
const H = '/admin/transparencia';
const STATUS_TONE: Record<string, Tone> = { PUBLISHED: 'success', DRAFT: 'pending', HIDDEN: 'neutral' };
const STATUS_LABEL: Record<string, string> = { PUBLISHED: 'Publicado', DRAFT: 'Borrador', HIDDEN: 'Oculto' };
const statusChip = (st: string) => <StatusChip tone={STATUS_TONE[st] ?? 'neutral'}>{STATUS_LABEL[st] ?? st}</StatusChip>;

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

  const offeringSelect = () => (f: { id: string; className: string }) => <select {...f} value={offering} onChange={e => setOffering(e.target.value)}>{OFFERING_IDS.map(o => <option key={o} value={o}>{offeringLabel(o)}</option>)}</select>;
  return (
    <div className="text-white">
      <AdminPageHeader href={H} title="Transparencia de proyectos" description="Actualizaciones, comentarios e impacto visibles para quienes participan en cada proyecto."
        stats={data ? [
          { label: 'Comentarios por revisar', value: data.pendingComments.length, tone: data.pendingComments.length > 0 ? 'pending' : 'success' },
          { label: 'Actualizaciones', value: data.updates.length, tone: 'info' },
          { label: 'Indicadores', value: data.metrics.length, tone: 'info' },
        ] : undefined} />
      {error && <div className="mb-4"><ErrorNotice>{error}</ErrorNotice></div>}

      <AdminPanel href={H} title={`Comentarios por revisar (${data?.pendingComments.length ?? 0})`} hint="Aprueba o oculta lo que escribe la comunidad antes de que sea visible.">
        {data && data.pendingComments.length === 0 && <EmptyState href={H} title="Sin comentarios pendientes" />}
        <ul className="space-y-3">
          {data?.pendingComments.map(c => (
            <li key={c.id} className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm">
              <strong>{c.author_label}</strong><p className="mt-1 whitespace-pre-line text-text-muted">{c.body}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btn('primary')} onClick={() => void run({ action: 'moderate_comment', id: c.id, status: 'APPROVED' })}>Aprobar</button>
                <button type="button" className={btn('neutral')} onClick={() => void run({ action: 'moderate_comment', id: c.id, status: 'HIDDEN' })}>Ocultar</button>
              </div>
            </li>
          ))}
        </ul>
      </AdminPanel>

      <AdminPanel href={H} title="Nueva actualización" hint="Guárdala como borrador o publícala de inmediato.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="tr-offering" label="Proyecto">{offeringSelect()}</Field>
          <Field id="tr-kind" label="Tipo">{f => <select {...f} value={kind} onChange={e => setKind(e.target.value)}>{UPDATE_KINDS.map(k => <option key={k} value={k}>{UPDATE_KIND_LABEL[k]}</option>)}</select>}</Field>
          <div className="sm:col-span-2"><Field id="tr-title" label="Título">{f => <input {...f} value={title} maxLength={140} onChange={e => setTitle(e.target.value)} />}</Field></div>
          <div className="sm:col-span-2"><Field id="tr-body" label="Contenido" help="Hasta 4000 caracteres.">{f => <textarea {...f} rows={5} value={body} maxLength={4000} onChange={e => setBody(e.target.value)} />}</Field></div>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className={btn('neutral')} onClick={() => void run({ action: 'create_update', offeringId: offering, kind, title, body }).then(() => { setTitle(''); setBody(''); })}>Guardar borrador</button>
          <button type="button" className={btn('primary')} onClick={() => void run({ action: 'create_update', offeringId: offering, kind, title, body, publish: true }).then(() => { setTitle(''); setBody(''); })}>Publicar</button>
        </div>
      </AdminPanel>

      <AdminPanel href={H} title="Actualizaciones">
        {data && data.updates.length === 0 && <EmptyState href={H} title="Aún no hay actualizaciones" />}
        <ul className="space-y-3">
          {data?.updates.map(u => (
            <li key={u.id} className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className="font-semibold">{u.title}</p><p className="text-xs text-text-muted">{offeringLabel(u.offering_id)}</p></div>
                <div className="flex flex-wrap items-center gap-2">
                  {statusChip(u.status)}
                  <button type="button" className={btn('neutral')} onClick={() => setEditU({ id: u.id, kind: u.kind, title: u.title, body: u.body })}>Editar</button>
                  {u.status !== 'PUBLISHED' && <button type="button" className={btn('primary')} onClick={() => void run({ action: 'set_update_status', id: u.id, status: 'PUBLISHED' })}>Publicar</button>}
                  {u.status !== 'HIDDEN' && <button type="button" className={btn('neutral')} onClick={() => void run({ action: 'set_update_status', id: u.id, status: 'HIDDEN' })}>Ocultar</button>}
                </div>
              </div>
              {editU?.id === u.id && <div className="mt-4 rounded-2xl border border-[#E0B84F]/30 p-4">
                <div className="grid gap-3">
                  <Field id={`eu-kind-${u.id}`} label="Tipo">{f => <select {...f} value={editU.kind} onChange={e => setEditU({ ...editU, kind: e.target.value })}>{UPDATE_KINDS.map(k => <option key={k} value={k}>{UPDATE_KIND_LABEL[k]}</option>)}</select>}</Field>
                  <Field id={`eu-title-${u.id}`} label="Título">{f => <input {...f} value={editU.title} maxLength={140} onChange={e => setEditU({ ...editU, title: e.target.value })} />}</Field>
                  <Field id={`eu-body-${u.id}`} label="Contenido" help="Los cambios se ven de inmediato si la novedad está publicada.">{f => <textarea {...f} rows={5} value={editU.body} maxLength={4000} onChange={e => setEditU({ ...editU, body: e.target.value })} />}</Field>
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button type="button" className={btn('primary')} onClick={() => void run({ action: 'edit_update', ...editU }).then(() => setEditU(null))}>Guardar cambios</button>
                  <button type="button" className={btn('neutral')} onClick={() => setEditU(null)}>Cancelar</button>
                </div>
              </div>}
            </li>
          ))}
        </ul>
      </AdminPanel>

      <AdminPanel href={H} title="Tablero de impacto" hint="Solo cifras verificadas en registros operativos, con fecha de corte. No se calculan automáticamente.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="m-offering" label="Proyecto">{offeringSelect()}</Field>
          <Field id="m-label" label="Indicador">{f => <input {...f} value={mLabel} maxLength={80} onChange={e => setMLabel(e.target.value)} placeholder="Empleos generados" />}</Field>
          <Field id="m-value" label="Valor" help="Entero.">{f => <input {...f} inputMode="numeric" value={mValue} onChange={e => setMValue(e.target.value.replace(/\D/g, ''))} />}</Field>
          <Field id="m-unit" label="Unidad">{f => <input {...f} value={mUnit} maxLength={24} onChange={e => setMUnit(e.target.value)} placeholder="personas" />}</Field>
          <Field id="m-date" label="Fecha de corte">{f => <input {...f} type="date" value={mDate} onChange={e => setMDate(e.target.value)} />}</Field>
        </div>
        <button type="button" className={`mt-4 ${btn('primary')}`}
          onClick={() => void run({ action: 'create_metric', offeringId: offering, label: mLabel, value: Number(mValue), unit: mUnit, asOf: mDate, publish: true }).then(() => { setMLabel(''); setMValue(''); })}>Publicar indicador</button>
        <ul className="mt-5 space-y-3">
          {data?.metrics.map(m => (
            <li key={m.id} className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className="font-semibold">{m.label}: <span className="tabular-nums">{m.value.toLocaleString('es-CO')}</span> {m.unit}</p><p className="text-xs text-text-muted">{offeringLabel(m.offering_id)} · al {m.as_of}</p></div>
                <div className="flex flex-wrap items-center gap-2">
                  {statusChip(m.status)}
                  <button type="button" className={btn('neutral')} onClick={() => setEditM({ id: m.id, label: m.label, value: String(m.value), unit: m.unit, asOf: m.as_of })}>Editar</button>
                  {m.status !== 'HIDDEN' && <button type="button" className={btn('neutral')} onClick={() => void run({ action: 'set_metric_status', id: m.id, status: 'HIDDEN' })}>Ocultar</button>}
                </div>
              </div>
              {editM?.id === m.id && <div className="mt-4 grid gap-3 rounded-2xl border border-[#E0B84F]/30 p-4 sm:grid-cols-2">
                <Field id={`em-label-${m.id}`} label="Indicador">{f => <input {...f} value={editM.label} maxLength={80} onChange={e => setEditM({ ...editM, label: e.target.value })} />}</Field>
                <Field id={`em-value-${m.id}`} label="Valor" help="Entero.">{f => <input {...f} inputMode="numeric" value={editM.value} onChange={e => setEditM({ ...editM, value: e.target.value.replace(/\D/g, '') })} />}</Field>
                <Field id={`em-unit-${m.id}`} label="Unidad">{f => <input {...f} value={editM.unit} maxLength={24} onChange={e => setEditM({ ...editM, unit: e.target.value })} />}</Field>
                <Field id={`em-date-${m.id}`} label="Fecha de corte">{f => <input {...f} type="date" value={editM.asOf} onChange={e => setEditM({ ...editM, asOf: e.target.value })} />}</Field>
                <div className="flex flex-wrap gap-3 sm:col-span-2">
                  <button type="button" className={btn('primary')} onClick={() => void run({ action: 'edit_metric', id: editM.id, label: editM.label, value: Number(editM.value), unit: editM.unit, asOf: editM.asOf }).then(() => setEditM(null))}>Guardar cambios</button>
                  <button type="button" className={btn('neutral')} onClick={() => setEditM(null)}>Cancelar</button>
                </div>
              </div>}
            </li>
          ))}
        </ul>
      </AdminPanel>
    </div>
  );
}

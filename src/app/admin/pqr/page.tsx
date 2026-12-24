'use client';

import { AdminPageHeader, EmptyState, StatusChip } from '@/components/admin/AdminPageUi';
import { useCallback, useEffect, useState } from 'react';
import { PQR_AREA_LABEL, PQR_KIND_LABEL, PQR_STATUS_LABEL, PQR_STATUSES } from '@/lib/pqr/pqr';

type Row = {
  id: string; radicado: string; kind: keyof typeof PQR_KIND_LABEL; area: keyof typeof PQR_AREA_LABEL; subject: string; description: string;
  contact_name: string; contact_email: string; status: (typeof PQR_STATUSES)[number]; response: string | null; internal_note: string | null;
  response_target_at: string; created_at: string;
};
const field = 'mt-1 block w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white';

export default function AdminPqrPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [filter, setFilter] = useState('open');
  const [msg, setMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { response: string; note: string }>>({});

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/pqr?status=${filter}`, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      setRows((await res.json()).cases as Row[]);
    } catch { setMsg('No se pudo cargar (solo superadmin).'); }
  }, [filter]);
  useEffect(() => { void load(); }, [load]);

  async function move(row: Row, status: string) {
    const d = drafts[row.id] ?? { response: row.response ?? '', note: row.internal_note ?? '' };
    const res = await fetch('/api/admin/pqr', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: row.id, status, response: d.response, internalNote: d.note }),
    });
    setMsg(res.ok ? 'Guardado.' : res.status === 400 ? 'Escribe la respuesta para el solicitante (mínimo 10 caracteres).' : 'La acción falló.');
    await load();
  }

  return (
    <div className="space-y-6 text-white">
      <AdminPageHeader href="/admin/pqr" title="PQR: peticiones, quejas y reclamos" stats={[{ label: 'Casos en la vista', value: rows.length, tone: 'info' }, { label: 'Fuera de plazo', value: rows.filter(x => x.status !== 'RESUELTO' && x.status !== 'CERRADO' && new Date(x.response_target_at) < new Date()).length, tone: 'danger' }]} description="Cada caso tiene radicado y el solicitante lo consulta con su código. El plazo objetivo de 15 días es una meta interna pendiente de confirmar con el abogado, no una promesa legal. Los datos de contacto son personales: úsalos solo para responder." />
      {msg && <p role="status" className="text-sm text-[#f0c668]">{msg}</p>}
      <label className="block text-xs">Mostrar
        <select className={field} value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="open">Abiertos (recibidos y en trámite)</option>
          {PQR_STATUSES.map(s => <option key={s} value={s}>{PQR_STATUS_LABEL[s]}</option>)}
        </select>
      </label>
      {rows.length === 0 && <EmptyState href="/admin/pqr" title="No hay casos en este filtro" text="Cambia el filtro para ver otros estados." />}
      {rows.map(r => {
        const d = drafts[r.id] ?? { response: r.response ?? '', note: r.internal_note ?? '' };
        const overdue = r.status !== 'RESUELTO' && r.status !== 'CERRADO' && new Date(r.response_target_at) < new Date();
        return (
          <section key={r.id} className="rounded-2xl border border-white/10 p-5 text-sm">
            <h2 className="text-lg font-semibold text-[#f0c668]">{r.radicado} · {PQR_KIND_LABEL[r.kind]} <StatusChip tone={r.status === 'RECIBIDO' ? 'pending' : r.status === 'EN_TRAMITE' ? 'review' : r.status === 'RESUELTO' ? 'success' : 'neutral'}>{PQR_STATUS_LABEL[r.status]}</StatusChip></h2>
            <p className="text-xs text-white/60">{PQR_AREA_LABEL[r.area]} · {r.contact_name} · {r.contact_email} · recibido {new Date(r.created_at).toLocaleString('es-CO')}</p>
            {overdue && <p className="mt-1 text-xs font-semibold text-red-300">Pasó el plazo objetivo interno ({new Date(r.response_target_at).toLocaleDateString('es-CO')}).</p>}
            <p className="mt-3 font-medium">{r.subject}</p>
            <p className="mt-1 whitespace-pre-wrap text-white/80">{r.description}</p>
            <label className="mt-3 block text-xs">Respuesta al solicitante (visible para él)
              <textarea className={field} rows={3} maxLength={4000} value={d.response} onChange={e => setDrafts(s => ({ ...s, [r.id]: { ...d, response: e.target.value } }))} />
            </label>
            <label className="mt-2 block text-xs">Nota interna (no se muestra)
              <textarea className={field} rows={2} maxLength={2000} value={d.note} onChange={e => setDrafts(s => ({ ...s, [r.id]: { ...d, note: e.target.value } }))} />
            </label>
            {r.status !== 'CERRADO' && (
              <div className="mt-3 flex flex-wrap gap-3">
                {r.status === 'RECIBIDO' && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void move(r, 'EN_TRAMITE')}>Pasar a en trámite</button>}
                {r.status !== 'RESUELTO' && <button type="button" className="min-h-11 rounded-lg bg-[#e3b653] px-3 text-xs font-bold text-[#171207]" onClick={() => void move(r, 'RESUELTO')}>Marcar resuelto</button>}
                {r.status === 'RESUELTO' && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void move(r, 'EN_TRAMITE')}>Reabrir</button>}
                <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void move(r, 'CERRADO')}>Cerrar</button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AdminPageHeader, AdminPanel, EmptyState, ErrorNotice, Field, StatusChip, StatusSteps, btn, type StepState, type Tone } from '@/components/admin/AdminPageUi';
import { INTEREST_STATUS_LABEL, adminInterestTransitions, type InterestStatus } from '@/lib/investment/interest-requests';
import { formatCOP } from '@/lib/investment/interest-format';

type Metrics = { total: number; byModality: Record<string, { total: number; open: number; formalized: number }>; medianResponseHours: number | null; formalizationRatePct: number | null };
type Row = {
  id: string; modality: string; offeringLabel: string; shareTenths: number | null; quotedAmountCop: number | null; termMonths: number | null;
  message: string | null; status: InterestStatus; userNote: string | null; internalNote: string | null; createdAt: string; updatedAt: string;
  person: { name: string | null; email: string | null };
};
const ERRORS: Record<string, string> = {
  NOTE_REQUIRED: 'La nota es obligatoria (5 a 500 caracteres).', NOT_ALLOWED: 'Ese cambio de estado no está permitido.',
  FORBIDDEN: 'Solo SUPER_ADMIN puede gestionar solicitudes.', UNAUTHORIZED: 'Sesión expirada. Inicia sesión de nuevo.', NOT_FOUND: 'La solicitud ya no existe.',
};
const fmt = (v: string) => new Date(v).toLocaleString('es-CO');

const H = '/admin/inversion/solicitudes';
function interestSteps(st: InterestStatus): Array<{ label: string; state: StepState }> {
  const at: Record<InterestStatus, number> = { SUBMITTED: 0, IN_REVIEW: 1, CONTACTED: 2, CLOSED_FORMALIZED: 3, CLOSED_DECLINED: 3, WITHDRAWN: 3 };
  const cur = at[st]; const closedBad = st === 'CLOSED_DECLINED' || st === 'WITHDRAWN';
  return [['Recibida'], ['En revisión'], ['Contactada'], [closedBad ? (st === 'WITHDRAWN' ? 'Retirada' : 'Declinada') : 'Formalizada']].map(([label], i): { label: string; state: StepState } => ({
    label, state: i < cur ? 'done' : i === cur ? (closedBad ? 'failed' : st === 'CLOSED_FORMALIZED' ? 'done' : 'current') : 'todo',
  }));
}
const INTEREST_TONE: Record<InterestStatus, Tone> = { SUBMITTED: 'pending', IN_REVIEW: 'review', CONTACTED: 'info', CLOSED_FORMALIZED: 'success', CLOSED_DECLINED: 'danger', WITHDRAWN: 'neutral' };

export default function InterestRequestsAdminPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [filter, setFilter] = useState('open');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [visible, setVisible] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetch(`/api/admin/investment/interests?status=${encodeURIComponent(filter)}`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo leer la cola.');
      setRows(body.requests); setSummary(body.summary ?? {}); setMetrics(body.metrics ?? null);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo leer la cola.'); }
    setLoading(false);
  }, [filter]);
  useEffect(() => { void load(); }, [load]);

  async function transition(row: Row, status: InterestStatus) {
    const note = (notes[row.id] ?? '').trim();
    if (note.length < 5) { setError(ERRORS.NOTE_REQUIRED); return; }
    if (!window.confirm(`Cambiar a «${INTEREST_STATUS_LABEL[status]}»?\n\nQueda registrado en auditoría.`)) return;
    setBusy(row.id); setError(null);
    try {
      const res = await fetch('/api/admin/investment/interests', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: row.id, status, note, visibleToUser: visible[row.id] ?? true }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo actualizar la solicitud.');
      setNotes(n => ({ ...n, [row.id]: '' }));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo actualizar la solicitud.'); }
    setBusy(null);
  }

  const openCount = metrics ? Object.values(metrics.byModality).reduce((n, m) => n + m.open, 0) : 0;
  return <div className="pb-8 text-white">
    <AdminPageHeader href="/admin/inversion/solicitudes" title="Solicitudes de inversión"
      description="Expresiones de interés sin compromiso (acciones, franquicias, financiamiento privado). Cambiar el estado no mueve dinero ni crea contratos."
      stats={metrics ? [{ label: 'Abiertas', value: openCount, tone: openCount > 0 ? 'pending' : 'success' }, { label: 'Totales', value: metrics.total, tone: 'info' }] : undefined}
      actions={<button type="button" onClick={() => void load()} className={btn('ghost')}><RefreshCw size={14} aria-hidden="true" /> Actualizar</button>} />
    {metrics && <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Métricas del embudo">
      {([['Solicitudes totales', String(metrics.total)], ['Abiertas', String(openCount)], ['Mediana de 1.ª respuesta', metrics.medianResponseHours === null ? '—' : `${metrics.medianResponseHours.toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`], ['Formalizadas vs. decididas', metrics.formalizationRatePct === null ? '—' : `${metrics.formalizationRatePct} %`]] as const).map(([k, v]) =>
        <div key={k} className="rounded-2xl border border-[#E0B84F]/20 bg-gradient-to-br from-[#E0B84F]/10 to-transparent p-4"><dt className="text-[10px] uppercase tracking-wider text-text-dim">{k}</dt><dd className="mt-1 font-outfit text-2xl font-semibold tabular-nums">{v}</dd></div>)}
    </dl>}
    {metrics && <ul className="mt-3 flex flex-wrap gap-2 text-xs text-text-muted">{Object.entries(metrics.byModality).map(([k, m]) => <li key={k} className="rounded-full border border-white/15 px-3 py-1">{k}: {m.total} ({m.open} abiertas)</li>)}</ul>}
    <div className="mt-5 max-w-xs">
      <Field id="interest-filter" label="Filtrar por estado">
        {f => <select {...f} value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="open">Abiertas</option>
          {(Object.keys(INTEREST_STATUS_LABEL) as InterestStatus[]).map(s => <option key={s} value={s}>{INTEREST_STATUS_LABEL[s]} ({summary[s] ?? 0})</option>)}
        </select>}
      </Field>
    </div>
    {error && <div className="mt-4"><ErrorNotice>{error}</ErrorNotice></div>}
    {loading && <p role="status" className="mt-4 text-sm text-white/65">Cargando…</p>}
    {!loading && rows.length === 0 && !error && <div className="mt-4"><EmptyState href="/admin/inversion/solicitudes" title="No hay solicitudes en este filtro" text="Cambia el filtro para ver otros estados." /></div>}
    <ul className="mt-2 space-y-4">
      {rows.map(row => {
        const next = adminInterestTransitions(row.status);
        return <AdminPanel as="li" key={row.id} href={H} title={row.offeringLabel} hint={<>{row.modality} · {row.person.name ?? 'Sin nombre'} · {row.person.email ?? 'sin correo'}</>}
          aside={<StatusChip tone={INTEREST_TONE[row.status]}>{INTEREST_STATUS_LABEL[row.status]}</StatusChip>}>
          <StatusSteps href={H} label={`Avance de la solicitud de ${row.person.name ?? 'persona'}`} steps={interestSteps(row.status)} />
          <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {row.shareTenths !== null && <div><dt className="text-[10px] uppercase tracking-wider text-text-dim">Participación</dt><dd className="tabular-nums">{(row.shareTenths / 10).toLocaleString('es-CO')} %</dd></div>}
            {row.quotedAmountCop !== null && <div><dt className="text-[10px] uppercase tracking-wider text-text-dim">Importe de referencia</dt><dd className="tabular-nums">{formatCOP(row.quotedAmountCop)}</dd></div>}
            {row.termMonths !== null && <div><dt className="text-[10px] uppercase tracking-wider text-text-dim">Plazo</dt><dd>{row.termMonths} meses</dd></div>}
            <div><dt className="text-[10px] uppercase tracking-wider text-text-dim">Registrada</dt><dd>{fmt(row.createdAt)}</dd></div>
          </dl>
          {row.message && <blockquote className="mt-3 rounded-xl border-l-2 border-[#E0B84F]/60 bg-white/5 p-3 text-sm">«{row.message}»</blockquote>}
          {row.internalNote && <p className="mt-2 text-xs text-text-muted">Última nota: {row.internalNote}</p>}
          {next.length > 0 && <div className="mt-4 border-t border-white/10 pt-4">
            <Field id={`note-${row.id}`} label="Nota obligatoria" help="5 a 500 caracteres; queda en auditoría.">
              {f => <textarea {...f} rows={2} maxLength={500} value={notes[row.id] ?? ''} onChange={e => setNotes(n => ({ ...n, [row.id]: e.target.value }))} />}
            </Field>
            <label className="mt-3 flex min-h-11 items-center gap-2 text-xs text-text-muted"><input type="checkbox" className="h-4 w-4" checked={visible[row.id] ?? true}
              onChange={e => setVisible(v => ({ ...v, [row.id]: e.target.checked }))} /> Mostrar la nota al usuario</label>
            <div className="mt-2 flex flex-wrap gap-2">
              {next.map(s => <button key={s} type="button" disabled={busy === row.id} onClick={() => void transition(row, s)}
                className={btn(s === 'CLOSED_DECLINED' ? 'warn' : 'ghost')}>{INTEREST_STATUS_LABEL[s]}</button>)}
            </div>
          </div>}
        </AdminPanel>;
      })}
    </ul>
  </div>;
}

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AdminPageHeader, EmptyState, StatusChip, type Tone } from '@/components/admin/AdminPageUi';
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
      actions={<button type="button" onClick={() => void load()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-semibold text-white transition hover:border-accent/40"><RefreshCw size={14} aria-hidden="true" /> Actualizar</button>} />
    {metrics && <dl className="mt-5 grid gap-3 sm:grid-cols-4" aria-label="Métricas del embudo">
      <div className="rounded-xl border border-white/10 bg-[#101315] p-4"><dt className="text-xs text-white/60">Solicitudes totales</dt><dd className="font-outfit text-2xl font-semibold">{metrics.total}</dd></div>
      <div className="rounded-xl border border-white/10 bg-[#101315] p-4"><dt className="text-xs text-white/60">Abiertas</dt><dd className="font-outfit text-2xl font-semibold">{Object.values(metrics.byModality).reduce((n, m) => n + m.open, 0)}</dd></div>
      <div className="rounded-xl border border-white/10 bg-[#101315] p-4"><dt className="text-xs text-white/60">Mediana de 1.ª respuesta</dt><dd className="font-outfit text-2xl font-semibold">{metrics.medianResponseHours === null ? '—' : `${metrics.medianResponseHours.toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`}</dd></div>
      <div className="rounded-xl border border-white/10 bg-[#101315] p-4"><dt className="text-xs text-white/60">Formalizadas vs. decididas</dt><dd className="font-outfit text-2xl font-semibold">{metrics.formalizationRatePct === null ? '—' : `${metrics.formalizationRatePct} %`}</dd></div>
    </dl>}
    {metrics && <ul className="mt-3 flex flex-wrap gap-2 text-xs text-white/70">{Object.entries(metrics.byModality).map(([k, m]) => <li key={k} className="rounded-full border border-white/15 px-3 py-1">{k}: {m.total} ({m.open} abiertas)</li>)}</ul>}
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <label className="text-sm text-white/70">Filtro
        <select value={filter} onChange={e => setFilter(e.target.value)} className="ml-2 min-h-11 rounded-xl border border-white/20 bg-[#101315] px-3 text-white">
          <option value="open">Abiertas</option>
          {(Object.keys(INTEREST_STATUS_LABEL) as InterestStatus[]).map(s => <option key={s} value={s}>{INTEREST_STATUS_LABEL[s]} ({summary[s] ?? 0})</option>)}
        </select>
      </label>
      <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]"><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
    </div>
    {error && <p role="alert" className="mt-4 rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">{error}</p>}
    {loading && <p role="status" className="mt-4 text-sm text-white/65">Cargando…</p>}
    {!loading && rows.length === 0 && !error && <div className="mt-4"><EmptyState href="/admin/inversion/solicitudes" title="No hay solicitudes en este filtro" text="Cambia el filtro para ver otros estados." /></div>}
    <ul className="mt-5 space-y-4">
      {rows.map(row => {
        const next = adminInterestTransitions(row.status);
        return <li key={row.id} className="rounded-2xl border border-white/10 bg-[#101315] p-5" style={{ borderLeft: '3px solid #E0B84F' }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs uppercase tracking-widest text-[#e3b653]">{row.modality}</p><h2 className="font-outfit text-lg font-semibold">{row.offeringLabel}</h2>
              <p className="mt-1 text-sm text-white/70">{row.person.name ?? 'Sin nombre'} · {row.person.email ?? 'sin correo'}</p></div>
            <StatusChip tone={INTEREST_TONE[row.status]}>{INTEREST_STATUS_LABEL[row.status]}</StatusChip>
          </div>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
            {row.shareTenths !== null && <div><dt className="text-white/60">Participación</dt><dd>{(row.shareTenths / 10).toLocaleString('es-CO')} %</dd></div>}
            {row.quotedAmountCop !== null && <div><dt className="text-white/60">Importe de referencia</dt><dd>{formatCOP(row.quotedAmountCop)}</dd></div>}
            {row.termMonths !== null && <div><dt className="text-white/60">Plazo</dt><dd>{row.termMonths} meses</dd></div>}
            <div><dt className="text-white/60">Registrada</dt><dd>{fmt(row.createdAt)}</dd></div>
          </dl>
          {row.message && <p className="mt-3 rounded-xl bg-white/5 p-3 text-sm">«{row.message}»</p>}
          {row.internalNote && <p className="mt-2 text-xs text-white/60">Última nota: {row.internalNote}</p>}
          {next.length > 0 && <div className="mt-4 border-t border-white/10 pt-4">
            <label className="text-xs text-white/60" htmlFor={`note-${row.id}`}>Nota obligatoria</label>
            <textarea id={`note-${row.id}`} rows={2} maxLength={500} value={notes[row.id] ?? ''} onChange={e => setNotes(n => ({ ...n, [row.id]: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 py-2 text-sm" />
            <label className="mt-2 flex items-center gap-2 text-xs text-white/70"><input type="checkbox" checked={visible[row.id] ?? true}
              onChange={e => setVisible(v => ({ ...v, [row.id]: e.target.checked }))} /> Mostrar la nota al usuario</label>
            <div className="mt-3 flex flex-wrap gap-2">
              {next.map(s => <button key={s} type="button" disabled={busy === row.id} onClick={() => void transition(row, s)}
                className="min-h-11 rounded-xl border border-[#e3b653]/50 px-4 text-sm font-semibold text-[#e3b653] disabled:opacity-50">{INTEREST_STATUS_LABEL[s]}</button>)}
            </div>
          </div>}
        </li>;
      })}
    </ul>
  </div>;
}

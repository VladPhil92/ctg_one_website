'use client';

import { useCallback, useEffect, useState } from 'react';
import { shareOfferings } from '@/lib/investment/share-offerings';
import { offeringLabel } from '@/lib/transparency/model';
import { parseOfferingProfile, type OfferingProfileContent } from '@/lib/investment/share-offering-info';

type Row = { offering_id: string; draft: unknown; published: unknown; version: number; draft_updated_at: string | null; published_at: string | null };
type Form = {
  issuer: string; stage: '' | 'OPERATING' | 'NOT_DEPLOYED';
  docs: { label: string; href: string; asOf: string }[];
  valAmount: string; valBasis: string; valAsOf: string;
  sales: { label: string; value: string; asOf: string }[];
  projAssumptions: string; projAsOf: string; projFigures: { label: string; value: string }[];
};

const field = 'mt-1 block w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white';
const btn = 'min-h-11 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white disabled:opacity-50';
const gold = 'min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50';
const small = 'rounded-lg border border-white/15 px-3 py-1 text-xs';
const ERRORS: Record<string, string> = {
  PROFILE_INVALID: 'Revisa los datos: enlaces que empiecen por https://, fechas AAAA-MM-DD, valoración en pesos enteros (sin puntos), ventas solo si el negocio está en operación y proyecciones solo si no está desplegado.',
  PROFILE_UNCHANGED: 'No hay cambios nuevos para publicar.', PROFILE_NOT_PUBLISHED: 'Esta ficha no está publicada.',
  REASON_REQUIRED: 'Escribe el motivo (mínimo 10 caracteres).',
};

const emptyForm = (): Form => ({ issuer: '', stage: '', docs: [], valAmount: '', valBasis: '', valAsOf: '', sales: [], projAssumptions: '', projAsOf: '', projFigures: [] });

function toForm(raw: unknown): Form {
  const c: OfferingProfileContent | null = raw && typeof raw === 'object' && Object.keys(raw as object).length ? parseOfferingProfile(raw) : null;
  if (!c) return emptyForm();
  return {
    issuer: c.issuerLegalName ?? '', stage: c.stage ?? '', docs: c.documents.map(d => ({ ...d })),
    valAmount: c.valuation ? String(c.valuation.amountCop) : '', valBasis: c.valuation?.basis ?? '', valAsOf: c.valuation?.asOf ?? '',
    sales: c.sales.map(s => ({ ...s })), projAssumptions: c.projection?.assumptions ?? '', projAsOf: c.projection?.asOf ?? '',
    projFigures: c.projection?.figures.map(f => ({ ...f })) ?? [],
  };
}

/** El formulario genera el borrador; el servidor y la base lo validan de nuevo. La valoración se envía como entero. */
function toDraft(f: Form): Record<string, unknown> {
  const draft: Record<string, unknown> = {
    issuerLegalName: f.issuer.trim() || null, stage: f.stage || null,
    documents: f.docs.filter(d => d.label.trim() || d.href.trim()),
    sales: f.sales.filter(s => s.label.trim() || s.value.trim()),
    valuation: null, projection: null,
  };
  if (f.valAmount.trim() || f.valBasis.trim()) draft.valuation = { amountCop: /^\d+$/.test(f.valAmount.trim()) ? Number(f.valAmount.trim()) : NaN, basis: f.valBasis.trim(), asOf: f.valAsOf.trim() };
  if (f.projAssumptions.trim() || f.projFigures.length) draft.projection = { assumptions: f.projAssumptions.trim(), asOf: f.projAsOf.trim(), figures: f.projFigures.filter(x => x.label.trim() || x.value.trim()) };
  return draft;
}

async function post(body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch('/api/admin/share-profiles', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (res.ok) return null;
  const d = await res.json().catch(() => ({}));
  return ERRORS[d.error] ?? 'La acción falló.';
}

export function ShareProfileEditor() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [offeringId, setOfferingId] = useState<string>(shareOfferings[0].id);
  const [form, setForm] = useState<Form>(emptyForm());
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (id: string) => {
    try {
      const res = await fetch('/api/admin/share-profiles', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      const data = await res.json() as { profiles: Row[] };
      setRows(data.profiles);
      const row = data.profiles.find(r => r.offering_id === id);
      setForm(toForm(row && Object.keys((row.draft ?? {}) as object).length ? row.draft : row?.published));
    } catch { setMsg({ kind: 'error', text: 'No se pudieron cargar las fichas (solo superadmin).' }); }
  }, []);
  useEffect(() => { void load(offeringId); }, [load, offeringId]);

  const row = rows?.find(r => r.offering_id === offeringId);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));
  const upd = <K extends 'docs' | 'sales' | 'projFigures'>(k: K, i: number, patch: Partial<Form[K][number]>) =>
    setForm(f => ({ ...f, [k]: (f[k] as object[]).map((x, j) => (j === i ? { ...x, ...patch } : x)) }) as Form);
  const del = (k: 'docs' | 'sales' | 'projFigures', i: number) => setForm(f => ({ ...f, [k]: (f[k] as object[]).filter((_, j) => j !== i) }) as Form);

  async function run(body: Record<string, unknown>, ok: string) {
    setBusy(true); setMsg(null);
    const err = body.action === 'publish' ? await saveThenPublish(body) : await post(body);
    setBusy(false);
    setMsg(err ? { kind: 'error', text: err } : { kind: 'ok', text: ok });
    if (!err) await load(offeringId);
  }
  async function saveThenPublish(body: Record<string, unknown>) {
    const saved = await post({ action: 'save_draft', offeringId, draft: toDraft(form) });
    return saved ?? post(body);
  }

  return <section className="rounded-2xl border border-white/10 p-5">
    <h2 className="font-outfit text-xl font-semibold text-[#e3b653]">Fichas informativas por empresa</h2>
    <p className="mt-1 text-xs text-white/60">Lo que publiques aquí es lo que ven los inversores en la ficha de cada oferta. Lo que no cargues sigue como "Pendiente de publicar". Usa solo datos que puedas respaldar.</p>
    <label className="mt-3 block text-sm">Empresa
      <select className={field} value={offeringId} onChange={e => { setOfferingId(e.target.value); setMsg(null); }}>
        {shareOfferings.map(o => <option key={o.id} value={o.id}>{offeringLabel(o.id)}</option>)}
      </select></label>
    {row && <p className="mt-2 text-xs text-white/60">
      {row.version > 0 ? `Publicado: versión ${row.version} (${new Date(row.published_at ?? '').toLocaleString('es-CO', { timeZone: 'America/Bogota' })})` : 'Sin publicar'}
      {row.draft_updated_at ? ` · borrador guardado ${new Date(row.draft_updated_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}` : ''}</p>}

    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Razón social de la sociedad responsable<input className={field} value={form.issuer} maxLength={200} onChange={e => set('issuer', e.target.value)} /></label>
      <label className="text-sm">Estado del negocio
        <select className={field} value={form.stage} onChange={e => set('stage', e.target.value as Form['stage'])}>
          <option value="">Sin definir</option><option value="OPERATING">En operación (muestra ventas)</option><option value="NOT_DEPLOYED">En desarrollo (muestra proyecciones)</option>
        </select></label>
    </div>

    <h3 className="mt-5 text-sm font-semibold">Documentos legales</h3>
    {form.docs.map((d, i) => <div key={i} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1.4fr_9rem_auto]">
      <input aria-label="Nombre del documento" placeholder="Nombre (ej. Certificado de existencia)" className={field} value={d.label} onChange={e => upd('docs', i, { label: e.target.value })} />
      <input aria-label="Enlace https del documento" placeholder="https://…" className={field} value={d.href} onChange={e => upd('docs', i, { href: e.target.value })} />
      <input aria-label="Vigente a (AAAA-MM-DD)" placeholder="AAAA-MM-DD" className={field} value={d.asOf} onChange={e => upd('docs', i, { asOf: e.target.value })} />
      <button type="button" className={small} onClick={() => del('docs', i)}>Quitar</button></div>)}
    <button type="button" className={`${small} mt-2`} onClick={() => setForm(f => ({ ...f, docs: [...f.docs, { label: '', href: '', asOf: '' }] }))}>Agregar documento</button>

    <h3 className="mt-5 text-sm font-semibold">Valoración</h3>
    <div className="mt-2 grid gap-2 sm:grid-cols-[12rem_1fr_9rem]">
      <input aria-label="Valoración en pesos enteros" inputMode="numeric" placeholder="Valor en COP (solo números)" className={field} value={form.valAmount} onChange={e => set('valAmount', e.target.value.replace(/\D/g, ''))} />
      <input aria-label="Base de la valoración" placeholder="Base (método y quién la hizo)" className={field} value={form.valBasis} onChange={e => set('valBasis', e.target.value)} />
      <input aria-label="Fecha de corte de la valoración" placeholder="AAAA-MM-DD" className={field} value={form.valAsOf} onChange={e => set('valAsOf', e.target.value)} /></div>

    {form.stage === 'OPERATING' && <>
      <h3 className="mt-5 text-sm font-semibold">Rendimiento de ventas</h3>
      {form.sales.map((s, i) => <div key={i} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_9rem_auto]">
        <input aria-label="Indicador de ventas" placeholder="Indicador (ej. Ventas brutas del festival)" className={field} value={s.label} onChange={e => upd('sales', i, { label: e.target.value })} />
        <input aria-label="Valor" placeholder="Valor (ej. $17.000.000 COP)" className={field} value={s.value} onChange={e => upd('sales', i, { value: e.target.value })} />
        <input aria-label="Fecha de corte" placeholder="AAAA-MM-DD" className={field} value={s.asOf} onChange={e => upd('sales', i, { asOf: e.target.value })} />
        <button type="button" className={small} onClick={() => del('sales', i)}>Quitar</button></div>)}
      <button type="button" className={`${small} mt-2`} onClick={() => setForm(f => ({ ...f, sales: [...f.sales, { label: '', value: '', asOf: '' }] }))}>Agregar cifra de ventas</button>
    </>}

    {form.stage === 'NOT_DEPLOYED' && <>
      <h3 className="mt-5 text-sm font-semibold">Proyecciones</h3>
      <textarea aria-label="Supuestos de la proyección" placeholder="Supuestos (mínimo 20 caracteres). Son estimaciones, no una promesa de rentabilidad." className={`${field} min-h-24`} value={form.projAssumptions} onChange={e => set('projAssumptions', e.target.value)} />
      <input aria-label="Fecha de la proyección" placeholder="AAAA-MM-DD" className={`${field} sm:w-40`} value={form.projAsOf} onChange={e => set('projAsOf', e.target.value)} />
      {form.projFigures.map((f, i) => <div key={i} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input aria-label="Indicador" placeholder="Indicador" className={field} value={f.label} onChange={e => upd('projFigures', i, { label: e.target.value })} />
        <input aria-label="Valor" placeholder="Valor estimado" className={field} value={f.value} onChange={e => upd('projFigures', i, { value: e.target.value })} />
        <button type="button" className={small} onClick={() => del('projFigures', i)}>Quitar</button></div>)}
      <button type="button" className={`${small} mt-2`} onClick={() => setForm(f => ({ ...f, projFigures: [...f.projFigures, { label: '', value: '' }] }))}>Agregar cifra proyectada</button>
    </>}
    {!form.stage && <p className="mt-4 text-xs text-white/60">Elige "En operación" para cargar ventas o "En desarrollo" para cargar proyecciones.</p>}

    {msg && <p role={msg.kind === 'error' ? 'alert' : 'status'} className={`mt-4 text-sm ${msg.kind === 'error' ? 'text-amber-300' : 'text-emerald-300'}`}>{msg.text}</p>}
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className={btn} disabled={busy} onClick={() => void run({ action: 'save_draft', offeringId, draft: toDraft(form) }, 'Borrador guardado. Los inversores aún no lo ven.')}>Guardar borrador</button>
      <button type="button" className={gold} disabled={busy} onClick={() => void run({ action: 'publish', offeringId }, 'Ficha publicada.')}>Guardar y publicar</button>
    </div>
    {row && row.version > 0 && row.published != null && <div className="mt-4">
      <label className="block text-sm">Retirar la ficha publicada (motivo, mínimo 10 caracteres)
        <input className={field} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <button type="button" className={`${btn} mt-2`} disabled={busy} onClick={() => void run({ action: 'unpublish', offeringId, reason }, 'Ficha retirada: los inversores vuelven a ver "Pendiente de publicar".')}>Retirar publicación</button>
    </div>}
  </section>;
}

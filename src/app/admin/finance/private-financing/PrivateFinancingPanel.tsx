'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { observationRatio, type FinancingObservation } from '@/lib/investment/private-financing-controls';

const cop = (value: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value);
const field = 'mt-1 block w-full rounded-xl border border-white/15 bg-slate-950 px-3 py-2 text-white';
const card = 'rounded-2xl border border-white/10 bg-white/[.035] p-5';
const empty = () => ({ equity: '', principal: '', creditors: '', obligations: '', date: '', evidence: '' });

export function PrivateFinancingPanel() {
  const [rows, setRows] = useState<FinancingObservation[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'locked' | 'error'>('loading');
  const [form, setForm] = useState(empty);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const response = await fetch('/api/admin/private-financing', { cache: 'no-store' });
      if (response.status === 403) { setState('locked'); return; }
      if (!response.ok) throw new Error();
      const data = await response.json();
      setRows(data.observations ?? []);
      setState('ready');
    } catch { setState('error'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setNotice('');
    try {
      const response = await fetch('/api/admin/private-financing', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equity_cop: Number(form.equity), reported_principal_cop: Number(form.principal),
          creditor_count: form.creditors === '' ? null : Number(form.creditors), obligation_count: Number(form.obligations),
          observed_on: form.date, evidence_reference: form.evidence.trim() || null }),
      });
      if (!response.ok) throw new Error(response.status === 403 ? 'Completa la autenticación multifactor.' : 'No se pudo guardar. Revisa los datos.');
      setForm(empty()); setNotice('Observación registrada. La revisión jurídica sigue pendiente.'); await load();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo guardar.'); }
    finally { setSaving(false); }
  }

  const latest = rows[0];
  const ratio = latest ? observationRatio(latest.equity_cop, latest.reported_principal_cop) : null;
  return <section className="mx-auto max-w-5xl space-y-5 text-white">
    <header className={card}>
      <p className="text-xs uppercase tracking-widest text-amber-300">Finanzas · Acceso restringido</p>
      <h1 className="mt-2 text-3xl font-semibold">Financiamiento privado</h1>
      <p className="mt-3 text-sm text-slate-300">Registro administrativo de Grupo PISÁO Food &amp; Drinks S.A.S. Las observaciones son declaraciones sujetas a verificación documental y jurídica.</p>
    </header>
    {state === 'loading' && <p role="status">Consultando registros…</p>}
    {state === 'locked' && <div className={card}><p>Se requiere acceso de superadministrador con autenticación multifactor.</p>
      <Link className="mt-3 inline-block text-amber-300 underline" href="/admin/security/mfa">Configurar o completar MFA</Link>
      <button className="ml-4 text-sm underline" onClick={() => void load()}>Reintentar</button></div>}
    {state === 'error' && <div className={card}><p>No se pudieron consultar los registros.</p><button onClick={() => void load()} className="underline">Reintentar</button></div>}
    {state === 'ready' && <>
      <div className={card}>
        <h2 className="text-xl font-semibold">Última observación</h2>
        {latest ? <>
          <p className="mt-2 text-sm text-slate-300">Fecha declarada {latest.observed_on} · {latest.source === 'owner_report' ? 'Declaración del titular' : 'Registro administrativo'}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div><p className="text-sm text-slate-300">Patrimonio líquido</p><strong>{cop(latest.equity_cop)}</strong></div>
            <div><p className="text-sm text-slate-300">Capital reportado</p><strong>{cop(latest.reported_principal_cop)}</strong></div>
            <div><p className="text-sm text-slate-300">Acreedores / obligaciones</p><strong>{latest.creditor_count ?? 'Sin verificar'} / {latest.obligation_count}</strong></div>
          </div>
          <p className="mt-4 text-sm text-slate-300">Capital reportado / patrimonio {ratio === null ? 'Sin cálculo' : ratio.toFixed(2) + '%'} · Indicador orientativo.</p>
        </> : <p className="mt-2 text-slate-300">Aún no hay observaciones.</p>}
        <p className="mt-4 rounded-xl border border-amber-300/30 p-3 text-sm text-amber-200">Revisión jurídica pendiente. Este módulo no autoriza ofertas, contratos ni desembolsos. Los indicadores por sí solos no acreditan cumplimiento.</p>
      </div>
      <form className={card + ' space-y-4'} onSubmit={save}>
        <h2 className="text-xl font-semibold">Registrar observación</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {([['equity','Patrimonio líquido (COP)'],['principal','Capital reportado (COP)'],['creditors','Número de acreedores'],['obligations','Número de obligaciones']] as const).map(([key,label]) =>
            <label key={key} className="text-sm">{label}<input className={field} type="number" min={key === 'equity' ? 1 : 0} step="1" required={key !== 'creditors'} value={form[key]} onChange={e => setForm({...form,[key]:e.target.value})} /></label>)}
          <label className="text-sm">Fecha de observación<input className={field} type="date" required value={form.date} onChange={e => setForm({...form,date:e.target.value})} /></label>
          <label className="text-sm">Referencia documental opcional<input className={field} maxLength={500} value={form.evidence} onChange={e => setForm({...form,evidence:e.target.value})} /></label>
        </div>
        <button disabled={saving} className="rounded-xl bg-amber-300 px-5 py-2 font-semibold text-slate-950 disabled:opacity-50">{saving ? 'Guardando…' : 'Guardar observación'}</button>
        {notice && <p role="status" className="text-sm text-amber-200">{notice}</p>}
      </form>
      <div className={card}><h2 className="text-xl font-semibold">Historial reciente</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-300">{rows.map(row => <li key={row.id}>{row.observed_on} · {cop(row.reported_principal_cop)} · {row.obligation_count} obligaciones</li>)}</ul>
      </div>
    </>}
  </section>;
}

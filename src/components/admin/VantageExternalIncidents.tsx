'use client';

import { useRef, useState } from 'react';
import { ClipboardList, CircleAlert } from 'lucide-react';
import { INCIDENT_REASONS, type IncidentKind, type VantageIncident, type VantageIncidentSnapshot } from '@/lib/credit/vantage-incidents';
import { effectiveProviderEvent, type ProviderAdminEvent } from '@/lib/credit/vantage-provider';

const date = (v:string) => new Date(v).toLocaleString('es-CO',{timeZone:'America/Bogota',dateStyle:'medium',timeStyle:'short'});
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const field='mt-1 block w-full min-w-0 rounded-lg border border-white/15 bg-[#111720] p-3 text-sm text-white';
const button='min-h-11 rounded-xl border border-white/15 px-3 text-sm disabled:opacity-40';
const labels={OPEN:'Pendiente',RESOLVED:'Resuelta',WITHDRAWN:'Retirada'} as const;
type Action={id:string;kind:IncidentKind|null;action:'OPEN'|'RESOLVED'|'WITHDRAWN'};

export function VantageIncidentOverview({snapshot,disabled,onOpen}:{snapshot:VantageIncidentSnapshot|null;disabled:boolean;onOpen:(id:string)=>void}) {
  return <section className="rounded-2xl border border-amber-300/25 bg-[#111720] p-4 sm:p-5" aria-label="Incidencias externas prioritarias">
    <h2 className="flex items-center gap-2 text-sm font-semibold text-[#f0c668]"><CircleAlert size={18}/> Incidencias externas · Vantage</h2>
    {!snapshot ? <p className="mt-2 text-sm text-amber-200">No se pudo consultar el seguimiento de incidencias. Actualiza la bandeja antes de gestionarlas.</p> : <>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-white/10 p-3"><p className="text-xs text-white/65">Pendientes</p><strong className="text-2xl tabular-nums">{snapshot.pending}</strong></div>
        <div className="rounded-xl border border-amber-300/20 p-3"><p className="text-xs text-amber-200">Objetivo vencido</p><strong className="text-2xl tabular-nums text-amber-200">{snapshot.overdue}</strong></div>
      </div>
      <p className="mt-2 text-xs text-white/60">Objetivo interno: 72 horas desde el registro. Al vencer, se encola un aviso al superadministrador; no es plazo de Vantage ni cambia decisiones o desembolsos.</p>
      {snapshot.alerts.length>0&&<ul className="mt-3 space-y-2">{snapshot.alerts.map(a=><li key={a.requestId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3 text-xs">
        <div><strong>Incidencia {a.requestId.slice(0,8).toUpperCase()}</strong><p className="mt-1 text-white/65">{a.caseCurrent?(a.overdue?'Vencida':'Pendiente'):'Radicación corregida · revisar'} · {date(a.dueAt)}</p></div>
        <button className={button} type="button" disabled={disabled} onClick={()=>onOpen(a.requestId)}>Abrir expediente</button>
      </li>)}</ul>}
      {snapshot.pending>snapshot.alerts.length&&<p className="mt-2 text-xs text-white/65">Se muestran las 12 incidencias de mayor antigüedad.</p>}
    </>}
  </section>;
}

export function VantageExternalIncidents({requestId,rows,history,disabled,onChanged}:{requestId:string;rows:VantageIncident[];history:ProviderAdminEvent[];disabled:boolean;onChanged:()=>void}) {
  const current=effectiveProviderEvent(history);
  const version=Math.max(0,...history.map(e=>e.sequence));
  const opened=rows.find(i=>i.status==='OPEN');
  const canOpen=!opened&&rows.length<10&&(current?.event_type==='FILED'||current?.event_type==='PROVIDER_APPROVED');
  const [kind,setKind]=useState<IncidentKind>('DOCUMENT_OBSERVATION');
  const [action,setAction]=useState<Action|null>(null);
  const [evidence,setEvidence]=useState('');
  const [occurredOn,setOccurredOn]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const pending=useRef(false);
  function begin(a:Action) {setAction(a);setEvidence('');setOccurredOn(today());setConfirmed(false);setError('');}
  async function save() {
    if (!action||!confirmed||pending.current||disabled) return;
    pending.current=true;setBusy(true);setError('');
    try {
      const res=await fetch('/api/admin/vantage-credit/incidents',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        requestId,incidentId:action.id,action:action.action,kind:action.kind,evidence:evidence.trim(),occurredOn,expectedVersion:version,confirmed:true,
      })});
      if (res.ok) {setAction(null);onChanged();}
      else setError(res.status===409?'La radicación o la incidencia cambió. Actualiza el expediente antes de continuar.':res.status===400?'Revisa el código y la fecha de la constancia.':'No se pudo guardar. Reintenta con los mismos datos.');
    } catch {setError('No se confirmó el registro. Reintenta con los mismos datos; no se duplicará.');}
    finally {pending.current=false;setBusy(false);}
  }
  if (!rows.length&&!canOpen) return null;
  return <section className="mt-4 space-y-3 rounded-xl border border-amber-300/25 bg-black/20 p-4" aria-label="Gestión de incidencias externas">
    <h4 className="flex items-center gap-2 text-sm font-semibold text-[#f0c668]"><ClipboardList size={18}/> Gestión de incidencias externas</h4>
    <p className="text-xs text-white/70">Registra observaciones verificadas en el portal o canal autorizado. El seguimiento no envía archivos, altera constancias ni mueve dinero.</p>
    {!!rows.length&&<ul className="space-y-2">{rows.map(i=><li key={i.id} className="rounded-lg border border-white/10 p-3 text-xs">
      <div className="flex flex-wrap justify-between gap-2"><strong>{INCIDENT_REASONS[i.kind]}</strong><span className={i.status==='OPEN'?'text-amber-200':'text-emerald-200'}>{labels[i.status]}</span></div>
      <p className="mt-1 break-words text-white/70">Radicación #{i.filingSequence} · Constancia {i.evidence} · {i.occurredOn}</p>
      <p className="mt-1 text-white/65">Registrada: {date(i.openedAt)} · Objetivo: {date(i.dueAt)}</p>
      {i.closedAt&&<p className="mt-1 break-words text-white/65">Cierre: {i.closedOn} · {i.closedEvidence}</p>}
      {i.status==='OPEN'&&<div className="mt-2 flex flex-wrap gap-2">
        {!i.caseCurrent&&<p className="w-full text-amber-200">La radicación vinculada fue corregida. Retira la incidencia local; no la declares resuelta.</p>}
        <button type="button" className={button} disabled={disabled||busy||!i.caseCurrent} onClick={()=>begin({id:i.id,kind:null,action:'RESOLVED'})}>Registrar resolución</button>
        <button type="button" className={button} disabled={disabled||busy} onClick={()=>begin({id:i.id,kind:null,action:'WITHDRAWN'})}>Retirar incidencia</button>
      </div>}
    </li>)}</ul>}
    {canOpen&&<div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-xs">Tipo de incidencia<select className={field} value={kind} disabled={busy||disabled} onChange={e=>setKind(e.target.value as IncidentKind)}>{Object.entries(INCIDENT_REASONS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <button type="button" className={button} disabled={disabled||busy} onClick={()=>begin({id:crypto.randomUUID(),kind,action:'OPEN'})}>Registrar incidencia</button>
    </div>}
    {!opened&&rows.length>=10&&<p className="text-xs text-amber-200">Límite de diez incidencias alcanzado. Escala a soporte.</p>}
    {action&&<form className="space-y-3 rounded-lg border border-[#e3b653]/30 p-3" onSubmit={e=>{e.preventDefault();void save();}}>
      <p className="text-sm font-semibold">{action.action==='OPEN'?'Confirmar observación externa':action.action==='RESOLVED'?'Confirmar resolución documentada':'Confirmar retiro local'}</p>
      <label className="block text-xs">Código de constancia (no cédulas, teléfonos, enlaces ni cuentas)<input className={field} required minLength={3} maxLength={80} value={evidence} onChange={e=>{setEvidence(e.target.value);setConfirmed(false);}} disabled={busy}/></label>
      <label className="block text-xs">Fecha de la constancia<input type="date" className={field} required max={today()} value={occurredOn} onChange={e=>{setOccurredOn(e.target.value);setConfirmed(false);}} disabled={busy}/></label>
      <label className="flex items-start gap-2 text-xs"><input required type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/> Confirmo que verifiqué la actuación y su constancia; no autoriza ninguna transferencia de datos o dinero.</label>
      {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}
      <div className="flex gap-2"><button type="submit" className={button} disabled={!confirmed||disabled||busy}>Confirmar incidencia</button><button type="button" className={button} disabled={busy} onClick={()=>setAction(null)}>Volver</button></div>
    </form>}
  </section>;
}

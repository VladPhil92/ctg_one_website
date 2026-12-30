'use client';

import { useRef, useState } from 'react';
import { FileCheck2, AlertCircle } from 'lucide-react';
import { VANTAGE_DOCUMENT_KINDS, VANTAGE_DOCUMENT_LABELS, type VantageDocumentKind } from '@/lib/credit/vantage-credit';
import { VANTAGE_CORRECTION_REASONS, VANTAGE_CORRECTION_STATUSES, latestCorrections, type VantageCorrection, type VantageCorrectionReason } from '@/lib/credit/vantage-corrections';

const button = 'inline-flex min-h-11 items-center rounded-lg border border-white/15 px-3 text-xs disabled:opacity-40';
const field = 'mt-1 block w-full min-w-0 rounded-lg border border-white/15 bg-[#111720] p-2 text-sm text-white';
const date = (d: string) => new Date(d).toLocaleString('es-CO',{timeZone:'America/Bogota',dateStyle:'medium',timeStyle:'short'});
type Review = 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN';
type Action = { action:'open'; correctionId:string; requestId:string; kind:VantageDocumentKind; reason:VantageCorrectionReason }
 | { action:'review'; correctionId:string; decision:Review };

export function VantageCorrectionPanel({ requestId, rows, open, disabled, onChanged, onView }: {
 requestId:string; rows:VantageCorrection[]; open:boolean; disabled:boolean; onChanged:()=>void; onView:(id:string)=>void;
}) {
 const [kind,setKind]=useState<VantageDocumentKind>('CEDULA_FRENTE');
 const [reason,setReason]=useState<VantageCorrectionReason>('ILLEGIBLE');
 const [action,setAction]=useState<Action|null>(null);
 const [confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const pending=useRef(false);
 const latest=latestCorrections(rows);
 const selected=latest.find(c=>c.kind===kind);
 const canOpen=open && (!selected || (!['OPEN','SUBMITTED'].includes(selected.status) && selected.revision<5));
 function select(value:Action) {setAction(value);setConfirmed(false);setError('');}
 async function submit() {
   if (!action || !confirmed || pending.current || !open) return;
   pending.current=true;setBusy(true);setError('');
   try {
     const res=await fetch('/api/admin/vantage-credit/corrections',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...action,confirmed:true})});
     if (res.ok) {setAction(null);onChanged();}
     else setError(res.status===409?'El expediente o el requerimiento cambió. Actualiza antes de continuar.':'No se pudo guardar. Comprueba tu sesión y reintenta.');
   } catch {setError('Conexión interrumpida. Puedes repetir la misma operación sin duplicarla.');}
   finally {pending.current=false;setBusy(false);}
 }
 if (!open && rows.length===0) return null;
 return <section className="mt-4 space-y-3 rounded-xl border border-[#e3b653]/25 bg-black/20 p-4">
   <h4 className="flex items-center gap-2 text-sm font-semibold"><FileCheck2 size={17} aria-hidden="true"/> Subsanación documental</h4>
   <p className="text-xs text-white/65">Las versiones originales se conservan. Una corrección solo reemplaza el documento vigente después de aceptarla. Gestión interna antes de aprobar el estudio; sin envío automático a Vantage.</p>
   {rows.length>0 && <ul className="space-y-2" aria-label="Historial de subsanaciones">{[...rows].reverse().map(c=>{
     const current=latest.some(x=>x.id===c.id);
     const overdue=open && current && c.status==='OPEN' && Date.parse(c.dueAt)<Date.now();
     return <li key={c.id} className="rounded-lg border border-white/10 p-3 text-xs">
       <div className="flex flex-wrap items-center justify-between gap-2"><strong>{VANTAGE_DOCUMENT_LABELS[c.kind]} · versión {c.revision}</strong><span className="text-[#f0c668]">{VANTAGE_CORRECTION_STATUSES[c.status]}</span></div>
       <p className="mt-1 text-white/70">{VANTAGE_CORRECTION_REASONS[c.reason]} · Solicitud: {date(c.requestedAt)}</p>
       <p className="mt-1 text-white/60">Objetivo interno de respuesta: {date(c.dueAt)} {overdue&&<strong className="text-amber-200">· Vencido</strong>}</p>
       {c.submittedAt&&<p className="text-white/60">Recibido: {date(c.submittedAt)}</p>}
       {c.decidedAt&&<p className="text-white/60">Revisado: {date(c.decidedAt)}</p>}
       <div className="mt-2 flex flex-wrap gap-2">
         {c.documentId&&<button className={button} type="button" disabled={disabled||busy} onClick={()=>onView(c.documentId!)}>Ver versión {c.revision}</button>}
         {open&&current&&c.status==='SUBMITTED'&&<><button className={button} type="button" disabled={disabled||busy||!c.documentId} onClick={()=>select({action:'review',correctionId:c.id,decision:'ACCEPTED'})}>Aceptar versión</button><button className={button} type="button" disabled={disabled||busy} onClick={()=>select({action:'review',correctionId:c.id,decision:'REJECTED'})}>No aceptar</button></>}
         {open&&current&&['OPEN','SUBMITTED','REJECTED'].includes(c.status)&&<button className={button} type="button" disabled={disabled||busy} onClick={()=>select({action:'review',correctionId:c.id,decision:'WITHDRAWN'})}>Retirar requerimiento</button>}
       </div>
     </li>;
   })}</ul>}
   {open&&<div className="grid gap-3 sm:grid-cols-2">
     <label className="text-xs">Documento a corregir<select className={field} value={kind} onChange={e=>setKind(e.target.value as VantageDocumentKind)} disabled={busy}>{VANTAGE_DOCUMENT_KINDS.map(k=><option key={k} value={k}>{VANTAGE_DOCUMENT_LABELS[k]}</option>)}</select></label>
     <label className="text-xs">Motivo del requerimiento<select className={field} value={reason} onChange={e=>setReason(e.target.value as VantageCorrectionReason)} disabled={busy}>{Object.entries(VANTAGE_CORRECTION_REASONS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
     <button type="button" className={button} disabled={disabled||busy||!canOpen} onClick={()=>select({action:'open',correctionId:crypto.randomUUID(),requestId,kind,reason})}>Solicitar corrección</button>
     {!canOpen&&<p className="text-xs text-white/60">Hay un requerimiento activo para este documento o se alcanzó el límite de 5 versiones.</p>}
   </div>}
   {action&&<div className="space-y-3 rounded-lg border border-[#e3b653]/30 p-3">
     <p className="text-sm font-semibold">{action.action==='open'?'Confirmar nuevo requerimiento':action.decision==='ACCEPTED'?'Confirmar aceptación de la versión':action.decision==='REJECTED'?'Confirmar no aceptación':'Confirmar retiro del requerimiento'}</p>
     {action.action==='review'&&action.decision==='WITHDRAWN'&&<p className="flex gap-2 text-xs text-amber-200"><AlertCircle size={16}/> Retirar conserva la última versión aceptada y libera este requerimiento; verifica que sea procedente.</p>}
     <label className="flex items-start gap-2 text-xs"><input className="mt-1" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/> Confirmo esta actuación interna y su notificación privada.</label>
     <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={disabled||busy||!confirmed} onClick={()=>void submit()}>Confirmar subsanación</button><button type="button" className={button} disabled={busy} onClick={()=>setAction(null)}>Volver</button></div>
   </div>}
   {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}
 </section>;
}

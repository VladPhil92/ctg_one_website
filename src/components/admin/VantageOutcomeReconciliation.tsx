'use client';

import { useRef, useState } from 'react';
import { ClipboardCheck, AlertTriangle } from 'lucide-react';
import { effectiveProviderEvent, PROVIDER_LABELS, type ProviderAdminEvent } from '@/lib/credit/vantage-provider';
import {
  OUTCOME_CHANNELS, OUTCOME_CHANNEL_LABELS, OUTCOME_REASONS, OUTCOME_REASON_LABELS, OUTCOME_STATE_LABELS,
  type OutcomeChannel, type OutcomeDisposition, type OutcomeReason, type OutcomeReview, type OutcomeSnapshot,
} from '@/lib/credit/vantage-reconciliation';

const field='mt-1 w-full rounded-xl border border-white/15 bg-[#111720] p-3 text-sm text-white';
const date=(value:string)=>new Date(value).toLocaleString('es-CO',{timeZone:'America/Bogota',dateStyle:'short',timeStyle:'short'});

export function VantageOutcomeOverview({snapshot,disabled,onOpen}:{snapshot:OutcomeSnapshot|null;disabled:boolean;onOpen:(id:string)=>void}) {
  return <section className="rounded-2xl border border-[#e3b653]/25 bg-[#111720] p-4 sm:p-5" aria-labelledby="vantage-outcome-title">
    <h2 id="vantage-outcome-title" className="flex items-center gap-2 text-lg font-semibold"><ClipboardCheck size={20} className="text-[#f0c668]" aria-hidden="true"/> Conciliación de resultados Vantage</h2>
    {!snapshot?<p className="mt-2 text-sm text-amber-200">Conciliación no disponible. Actualiza para recuperar el estado.</p>:<>
      <p className="mt-1 text-xs text-white/65">Resultados externos terminales vigentes (desembolso o no aprobación), dentro de la retención de un año. Revisión humana, no liquidación financiera.</p>
      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {([['Resultados terminales',snapshot.terminal,'text-white'],['Conciliados',snapshot.matched,'text-emerald-200'],['Por conciliar',snapshot.pending,'text-[#f0c668]'],['Discrepancias',snapshot.discrepancies,'text-amber-200']] as const).map(([label,count,color])=><div key={label} className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-xs text-white/65">{label}</p><strong className={'mt-1 block text-2xl tabular-nums '+color}>{count.toLocaleString('es-CO')}</strong></div>)}
      </div>
      <p className="mt-2 text-xs text-white/65">{snapshot.terminal===0?'Sin resultados reales para conciliar; no hay base para medir cobertura.':`Cobertura conciliada: ${(100*snapshot.matched/snapshot.terminal).toLocaleString('es-CO',{maximumFractionDigits:1})} % (${snapshot.matched} de ${snapshot.terminal}).`}</p>
      {snapshot.priorities.length>0&&<div className="mt-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle size={16} className="text-amber-200" aria-hidden="true"/> Prioridades de conciliación</h3>
        <div className="mt-2 grid gap-2 md:grid-cols-2">{snapshot.priorities.map(row=><button key={row.requestId} type="button" disabled={disabled} onClick={()=>onOpen(row.requestId)} className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3 text-left text-xs hover:border-[#e3b653] disabled:opacity-40"><span><strong className="block text-[#f0c668]">Solicitud {row.requestId.slice(0,8).toUpperCase()}</strong><span>{PROVIDER_LABELS[row.outcome]} · {date(row.recordedAt)}</span></span><span className="text-amber-200">{OUTCOME_STATE_LABELS[row.state]}</span></button>)}</div>
        {snapshot.pending+snapshot.discrepancies>snapshot.priorities.length&&<p className="mt-2 text-xs text-white/65">Se muestran {snapshot.priorities.length} prioridades de {snapshot.pending+snapshot.discrepancies} resultados pendientes o con discrepancia.</p>}
      </div>}
    </>}
  </section>;
}

export function VantageOutcomeReview({row,history,disabled,onChanged}:{row:OutcomeReview|null;history:ProviderAdminEvent[];disabled:boolean;onChanged:()=>void}) {
  const current=effectiveProviderEvent(history);
  const version=Math.max(0,...history.map(e=>e.sequence));
  const eligible=current?.event_type==='DISBURSED'||current?.event_type==='PROVIDER_REJECTED';
  const [disposition,setDisposition]=useState<OutcomeDisposition>('MATCHED');
  const [channel,setChannel]=useState<OutcomeChannel|''>('');
  const [reason,setReason]=useState<OutcomeReason|''>('');
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const pending=useRef(false);
  const key=useRef('');
  if (!eligible) return null;
  if (!row || row.providerVersion!==version || row.outcomeSequence!==current.sequence || row.outcome!==current.event_type) return <p role="status" className="mt-3 text-sm text-amber-200">Estado de conciliación no disponible o desactualizado. Actualiza el expediente.</p>;
  const review=row;
  function changed(){key.current='';setConfirmed(false);setMessage('');}
  async function save(){
    if (!channel||!confirmed||pending.current||(disposition==='DISCREPANCY'&&!reason)||review.revision>=30) return;
    if (!key.current) key.current=crypto.randomUUID();
    pending.current=true;setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/admin/vantage-credit/reconciliation',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        id:review.requestId,expectedVersion:review.providerVersion,expectedSequence:review.outcomeSequence,expectedRevision:review.revision,
        disposition,channel,reason:disposition==='DISCREPANCY'?reason:null,idempotencyKey:key.current,confirmed,
      })});
      if(response.ok){setConfirmed(false);setMessage('Revisión registrada.');onChanged();}
      else if(response.status===409){setMessage('El historial cambió. Actualiza el expediente antes de repetir.');setConfirmed(false);}
      else setMessage('No se pudo confirmar la revisión. Consulta tu sesión y reintenta sin cambiar los datos.');
    }catch{setMessage('Conexión interrumpida. Reintentar sin cambiar los datos conserva la misma clave.');}
    finally{pending.current=false;setBusy(false);}
  }
  return <section aria-label="Conciliación del resultado externo" className="mt-4 rounded-xl border border-[#e3b653]/25 bg-black/20 p-4">
    <h4 className="flex items-center gap-2 text-sm font-semibold text-[#f0c668]"><ClipboardCheck size={18} aria-hidden="true"/> Conciliación del resultado externo</h4>
    <p className="mt-2 text-sm font-semibold">{OUTCOME_STATE_LABELS[review.state]}</p>
    {review.superseded&&<p className="mt-1 text-xs text-amber-200">La revisión anterior corresponde a otra versión del historial. Se requiere una nueva.</p>}
    {review.reviewedAt&&<p className="mt-1 text-xs text-white/65">Revisión {review.revision} · {date(review.reviewedAt)} · {review.channel&&OUTCOME_CHANNEL_LABELS[review.channel]}{review.reason?' · '+OUTCOME_REASON_LABELS[review.reason]:''}</p>}
    <p className="mt-2 text-xs text-white/65">Compara el resultado, referencia, fecha, constancia y, si aplica, monto local con la confirmación de Vantage. Si hay diferencias, registra la discrepancia y utiliza el seguimiento externo para corregir el historial con evidencia. No modifica el resultado ni genera pagos.</p>
    {review.revision>=30?<p className="mt-3 text-xs text-amber-200">Límite de revisiones alcanzado. Escala al equipo de soporte.</p>:<form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();void save();}}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs">Resultado de la comparación<select className={field} value={disposition} disabled={busy||disabled} onChange={e=>{changed();setDisposition(e.target.value as OutcomeDisposition);setReason('');}}><option value="MATCHED">Coincide con la constancia</option><option value="DISCREPANCY">Existe una discrepancia</option></select></label>
        <label className="text-xs">Canal consultado<select className={field} value={channel} required disabled={busy||disabled} onChange={e=>{changed();setChannel(e.target.value as OutcomeChannel| '');}}><option value="">Seleccionar canal</option>{OUTCOME_CHANNELS.map(c=><option key={c} value={c}>{OUTCOME_CHANNEL_LABELS[c]}</option>)}</select></label>
      </div>
      {disposition==='DISCREPANCY'&&<label className="block text-xs">Motivo de discrepancia<select className={field} value={reason} required disabled={busy||disabled} onChange={e=>{changed();setReason(e.target.value as OutcomeReason|'');}}><option value="">Seleccionar motivo</option>{OUTCOME_REASONS.filter(r=>r!=='AMOUNT'||review.outcome==='DISBURSED').map(r=><option key={r} value={r}>{OUTCOME_REASON_LABELS[r]}</option>)}</select></label>}
      <label className="flex items-start gap-2 text-sm text-white/80"><input className="mt-1" type="checkbox" checked={confirmed} disabled={busy||disabled} required onChange={e=>setConfirmed(e.target.checked)}/> Confirmo que comparé el registro con una constancia del canal autorizado.</label>
      <button type="submit" disabled={busy||disabled||!channel||!confirmed||(disposition==='DISCREPANCY'&&!reason)} className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-black disabled:opacity-40">{busy?'Registrando…':'Registrar conciliación'}</button>
      {message&&<p role="status" className="text-xs text-amber-200">{message}</p>}
    </form>}
  </section>;
}

'use client';

import { useRef, useState } from 'react';
import { ClipboardCheck, ShieldAlert } from 'lucide-react';
import { VANTAGE_QUALITY_CHECKS, type VantageQualityCheck, type VantagePreflight } from '@/lib/credit/vantage-integration';

export function VantagePilotQuality({ preflight, disabled, onChanged }: {
  preflight: VantagePreflight; disabled: boolean; onChanged: () => void;
}) {
  const [checks,setChecks] = useState<Partial<Record<VantageQualityCheck,boolean>>>({});
  const [confirmed,setConfirmed] = useState(false);
  const [withdraw,setWithdraw] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const pending=useRef(false);
  const state=preflight.qualityState;
  const keys=Object.keys(VANTAGE_QUALITY_CHECKS) as VantageQualityCheck[];
  const complete=keys.every(k=>checks[k]===true);
  async function save(action:'REVIEW'|'WITHDRAW') {
    if (disabled || pending.current || !confirmed || preflight.state!=='PREPARED' ||
      !preflight.fingerprint || preflight.qualityRevision===null ||
      (action==='REVIEW' && !complete) || (action==='WITHDRAW' && !withdraw)) return;
    pending.current=true;setBusy(true);setError('');
    try {
      const res=await fetch('/api/admin/vantage-credit/quality',{method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({
          id:preflight.requestId,expectedVersion:preflight.providerVersion,fingerprint:preflight.fingerprint,
          expectedRevision:preflight.qualityRevision,action,
          checks:action==='REVIEW'?checks:{},confirmed:true,
        })});
      if(res.ok){setChecks({});setConfirmed(false);setWithdraw(false);onChanged();}
      else if(res.status===409){setConfirmed(false);setError('La revisión o el expediente cambió. Actualiza la bandeja.');}
      else setError('No se pudo registrar la revisión. Verifica la sesión e inténtalo de nuevo.');
    } catch {setError('Conexión interrumpida. Puedes reintentar la misma revisión sin duplicarla.');}
    finally {pending.current=false;setBusy(false);}
  }
  if(!state || state==='UNAVAILABLE') return null;
  const reviewed=state==='REVIEWED'||state==='FILED_REVIEWED';
  const filed=state==='FILED_REVIEWED'||state==='FILED_UNREVIEWED';
  return <section className="mt-4 space-y-3 rounded-xl border border-[#e3b653]/20 bg-[#e3b653]/[.035] p-4" aria-label="Control de calidad del expediente">
    <h5 className="flex items-center gap-2 text-sm font-semibold text-[#f0c668]"><ClipboardCheck size={18} aria-hidden="true"/> Control de calidad · piloto supervisado</h5>
    <p className="text-xs text-white/70">Constancia humana vinculada a los documentos efectivos de la preparación. No es una aprobación ni una autorización automática de Vantage.</p>
    {reviewed ? <>
      <p className="text-sm font-semibold text-emerald-200">{filed?'Revisión registrada antes de la constancia de radicación':'Revisión de calidad registrada'}</p>
      {preflight.qualityReviewedAt&&<p className="text-xs text-white/65">{new Date(preflight.qualityReviewedAt).toLocaleString('es-CO',{timeZone:'America/Bogota',dateStyle:'medium',timeStyle:'short'})}</p>}
      {!filed&&<div className="space-y-2">
        {!withdraw?<button type="button" className="min-h-11 rounded-xl border border-white/15 px-3 text-xs disabled:opacity-40" disabled={disabled||busy} onClick={()=>{setWithdraw(true);setConfirmed(false);setError('');}}>Retirar revisión</button>:<>
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} disabled={disabled||busy} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo retirar la constancia local de calidad.</label>
          <div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-xl border border-amber-300/30 px-3 text-xs disabled:opacity-40" disabled={disabled||busy||!confirmed} onClick={()=>void save('WITHDRAW')}>Confirmar retiro</button><button type="button" className="min-h-11 rounded-xl border border-white/15 px-3 text-xs" disabled={busy} onClick={()=>{setWithdraw(false);setConfirmed(false);}}>Volver</button></div>
        </>}
      </div>}
    </>: filed ? <p className="flex gap-2 text-xs text-amber-200"><ShieldAlert size={16} className="shrink-0" aria-hidden="true"/> Radicación registrada sin constancia previa de revisión. Incluye casos históricos; no altera el estado ni impide registrar hechos reales.</p> : <>
      <p className="text-xs text-amber-200">{state==='WITHDRAWN'?'Revisión retirada; completa de nuevo el control.':'Revisión pendiente antes de gestionar la radicación manual.'}</p>
      <fieldset className="space-y-2" disabled={disabled||busy}>
        <legend className="mb-2 text-xs font-medium text-white/80">Lista de verificación · {keys.filter(k=>checks[k]).length} de {keys.length}</legend>
        {keys.map(k=><label key={k} className="flex items-start gap-2 text-xs text-white/80">
          <input type="checkbox" className="mt-0.5 accent-[#e3b653]" checked={checks[k]===true}
            onChange={e=>{setChecks(old=>({...old,[k]:e.target.checked}));setConfirmed(false);setError('');}}/>{VANTAGE_QUALITY_CHECKS[k]}
        </label>)}
      </fieldset>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} disabled={disabled||busy||!complete} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo que realicé personalmente la revisión.</label>
      <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-40" disabled={disabled||busy||!complete||!confirmed} onClick={()=>void save('REVIEW')}>{busy?'Registrando…':'Registrar revisión de calidad'}</button>
    </>}
    {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}
  </section>;
}

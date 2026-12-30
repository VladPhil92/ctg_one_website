'use client';

import { useRef, useState } from 'react';
import { VANTAGE_DOCUMENT_LABELS } from '@/lib/credit/vantage-credit';
import { VANTAGE_CORRECTION_REASONS,VANTAGE_CORRECTION_STATUSES,type VantageCorrection } from '@/lib/credit/vantage-corrections';
const errors: Record<string,string> = {
 KYC_REQUIRED:'Verifica tu identidad antes de subir el documento.',
 FILE_LOCKED:'La primera versión quedó reservada. Reintenta con el mismo archivo; si necesitas cambiarlo, solicita al asesor que retire el requerimiento y abra uno nuevo.',
 CORRECTION_CONFLICT:'No se pudo confirmar la recepción. Actualiza el estado y reintenta con el mismo archivo si sigue pendiente.',
 TOO_LARGE:'El archivo supera 8 MB.',TOO_LARGE_OR_EMPTY:'El archivo está vacío o supera 8 MB.',
 UNSUPPORTED_TYPE:'Usa un PDF, JPEG, PNG o WebP.',TYPE_MISMATCH:'El contenido no coincide con el tipo del archivo.',
 RATE_LIMITED:'Demasiados intentos; espera unos minutos.',
};
export function VantageCorrectionRequest({rows,open,kycVerified,onChanged}:{rows:VantageCorrection[];open:boolean;kycVerified:boolean;onChanged:()=>Promise<void>}) {
 const [uploading,setUploading]=useState<string|null>(null);
 const [msg,setMsg]=useState('');
 const pending=useRef(false);
 async function submit(c:VantageCorrection,file:File|undefined) {
   if (!file||pending.current||!open||!kycVerified||c.status!=='OPEN') return;
   if (file.size===0||file.size>8*1024*1024) {setMsg(errors.TOO_LARGE_OR_EMPTY);return;}
   pending.current=true;setUploading(c.id);setMsg('');
   try {
     const res=await fetch('/api/credit/vantage/corrections',{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type,'x-correction-id':c.id},body:file});
     const data=await res.json().catch(()=>({}));
     setMsg(res.ok?'Documento enviado para revisión.':errors[data.error]??'No pudimos confirmar la corrección. Consulta el estado y reintenta con el mismo archivo.');
   } catch {setMsg('No pudimos confirmar la corrección. Consulta el estado y reintenta con el mismo archivo.');}
   finally {await onChanged();pending.current=false;setUploading(null);}
 }
 if (!rows.length) return null;
 return <section className="mt-4 space-y-3 rounded-xl border border-[#e3b653]/30 bg-[#e3b653]/[.04] p-3" aria-label="Correcciones de documentos">
   <h4 className="font-semibold text-[#f0c668]">Correcciones de documentos</h4>
   <p className="text-xs text-white/70">Si te solicitamos corregir un documento, envía una nueva versión desde aquí. El estudio continúa cuando el asesor la revise. No es una aprobación del crédito.</p>
   {msg&&<p role="status" className="text-xs text-[#f0c668]">{msg}</p>}
   {[...rows].reverse().map(c=><div key={c.id} className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-3">
     <strong className="block text-sm">{VANTAGE_DOCUMENT_LABELS[c.kind]} · versión {c.revision}</strong>
     <p className="text-xs text-white/75">{VANTAGE_CORRECTION_REASONS[c.reason]}</p>
     <p className="text-xs font-semibold text-[#f0c668]">{VANTAGE_CORRECTION_STATUSES[c.status]}</p>
     {open&&c.status==='OPEN'&&<>
       <p className="text-xs text-white/65">Fecha objetivo: {new Date(c.dueAt).toLocaleString('es-CO',{timeZone:'America/Bogota',dateStyle:'medium',timeStyle:'short'})}. Si ya pasó, puedes enviar el documento mientras el estudio esté abierto.</p>
       {kycVerified?<label className="block text-xs">Seleccionar versión corregida · PDF, JPG, PNG o WebP, hasta 8 MB<input type="file" className="mt-2 block w-full min-w-0 text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-[#e3b653] file:p-2 file:text-black" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={!!uploading} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void submit(c,file);}}/>{uploading===c.id&&<span role="status">Enviando documento…</span>}</label>:<a className="text-xs underline" href="/dashboard/kyc">Verificar mi identidad</a>}
     </>}
   </div>)}
 </section>;
}

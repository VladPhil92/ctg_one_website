'use client';

import { useState, type FormEvent } from 'react';
import { PQR_AREAS, PQR_AREA_LABEL, PQR_KINDS, PQR_KIND_LABEL, PQR_STATUS_LABEL } from '@/lib/pqr/pqr';

const field = 'mt-1 block w-full rounded-lg border border-white/15 bg-black/40 p-3 text-sm text-white';
type Created = { radicado: string; accessCode: string };
type Found = { radicado: string; kind: keyof typeof PQR_KIND_LABEL; status: keyof typeof PQR_STATUS_LABEL; response: string | null; createdAt: string; responseTargetAt: string; history: Array<{ status: keyof typeof PQR_STATUS_LABEL; at: string }> };

export function PqrForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/pqr', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: f.get('kind'), area: f.get('area'), subject: f.get('subject'), description: f.get('description'),
          contactName: f.get('contactName'), contactEmail: f.get('contactEmail'),
          acceptDataTreatment: f.get('acceptDataTreatment') === 'on', website: f.get('website') ?? '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error ?? 'No se pudo registrar la solicitud.'); return; }
      setCreated(data as Created);
    } catch { setError('Sin conexión. Inténtalo de nuevo.'); } finally { setBusy(false); }
  }

  async function lookup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setLookupError(null); setFound(null);
    const res = await fetch('/api/pqr/consulta', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ radicado: f.get('radicado'), accessCode: f.get('accessCode') }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res || !res.ok) { setLookupError(data?.error ?? 'No se pudo consultar.'); return; }
    setFound(data.case as Found);
  }

  return (
    <div className="mt-8 space-y-10">
      {created ? (
        <div role="status" className="rounded-2xl border border-[#e3b653]/40 p-5 text-sm">
          <h2 className="text-lg font-semibold text-[#f0c668]">Solicitud radicada</h2>
          <p className="mt-2">Radicado: <strong>{created.radicado}</strong></p>
          <p>Código de consulta: <strong className="tracking-widest">{created.accessCode}</strong></p>
          <p className="mt-2 text-white/70">Guarda ambos datos ahora: el código se muestra una sola vez y no podemos recuperarlo.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" aria-label="Radicar solicitud">
          <label className="block text-xs">Tipo
            <select name="kind" className={field} required defaultValue="PETICION">{PQR_KINDS.map(k => <option key={k} value={k}>{PQR_KIND_LABEL[k]}</option>)}</select>
          </label>
          <label className="block text-xs">Tema
            <select name="area" className={field} required defaultValue="GENERAL">{PQR_AREAS.map(a => <option key={a} value={a}>{PQR_AREA_LABEL[a]}</option>)}</select>
          </label>
          <label className="block text-xs">Asunto<input name="subject" className={field} required minLength={5} maxLength={140} /></label>
          <label className="block text-xs">Descripción<textarea name="description" className={field} rows={6} required minLength={20} maxLength={4000} /></label>
          <label className="block text-xs">Nombre<input name="contactName" className={field} required minLength={2} maxLength={120} autoComplete="name" /></label>
          <label className="block text-xs">Correo para responderte<input name="contactEmail" type="email" className={field} required maxLength={254} autoComplete="email" /></label>
          <div aria-hidden="true" className="hidden"><label>Sitio web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
          <label className="flex items-start gap-3 text-xs text-white/80">
            <input name="acceptDataTreatment" type="checkbox" required className="mt-0.5 h-5 w-5" />
            <span>Autorizo a CTG One a tratar mis datos de contacto únicamente para tramitar y responder esta solicitud, según la <a className="underline" href="/privacy">política de privacidad</a>. Puedo pedir su actualización o supresión por este mismo canal.</span>
          </label>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-[#e3b653] px-5 text-sm font-bold text-[#171207] disabled:opacity-60">{busy ? 'Enviando…' : 'Radicar solicitud'}</button>
        </form>
      )}

      <form onSubmit={lookup} className="space-y-3 border-t border-white/10 pt-8" aria-label="Consultar solicitud">
        <h2 className="text-lg font-semibold">Consultar una solicitud</h2>
        <label className="block text-xs">Radicado<input name="radicado" className={field} placeholder="PQR-2026-000001" required /></label>
        <label className="block text-xs">Código de consulta<input name="accessCode" className={field} required maxLength={10} autoComplete="off" /></label>
        {lookupError && <p role="alert" className="text-sm text-red-300">{lookupError}</p>}
        <button type="submit" className="min-h-11 rounded-xl border border-white/20 px-5 text-sm">Consultar</button>
        {found && (
          <div role="status" className="mt-3 rounded-2xl border border-white/10 p-4 text-sm">
            <p><strong>{found.radicado}</strong> · {PQR_KIND_LABEL[found.kind]} · {PQR_STATUS_LABEL[found.status]}</p>
            <p className="text-xs text-white/60">Radicado el {new Date(found.createdAt).toLocaleDateString('es-CO')}. Plazo objetivo interno de respuesta: {new Date(found.responseTargetAt).toLocaleDateString('es-CO')}.</p>
            <ul className="mt-2 text-xs text-white/70">{found.history.map(h => <li key={h.at + h.status}>{PQR_STATUS_LABEL[h.status]} · {new Date(h.at).toLocaleString('es-CO')}</li>)}</ul>
            {found.response && <p className="mt-3 whitespace-pre-wrap"><strong>Respuesta:</strong> {found.response}</p>}
          </div>
        )}
      </form>
    </div>
  );
}

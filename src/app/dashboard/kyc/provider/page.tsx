'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Session = { state: string; expires_at: string };
type Status = { available: boolean; provider?: string; privacyUrl?: string; session: Session | null };

export default function ProviderVerificationPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    try {
      const res = await fetch('/api/account/kyc-provider', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      setStatus(await res.json());
    } catch { setError('No se pudo consultar el estado. Inicia sesión y confirma tu correo.'); }
  }
  useEffect(() => { void refresh(); }, []);

  async function start() {
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/account/kyc-provider', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ consent }),
      });
      const data = await res.json();
      if (!res.ok || typeof data.url !== 'string') throw new Error(data.error ?? 'No se pudo iniciar.');
      window.location.assign(data.url);
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo iniciar.'); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto max-w-xl space-y-5 px-5 py-10 text-white">
    <Link href="/dashboard/kyc" className="text-accent underline">Volver a verificación de identidad</Link>
    <h1 className="text-3xl font-bold">Verificación asistida de identidad</h1>
    <p>La comprobación del documento y la prueba de vida se realizan con el proveedor autorizado. La aprobación de la cuenta requiere revisión.</p>
    {!status && !error && <p role="status">Consultando disponibilidad…</p>}
    {status && !status.available && <p>La verificación asistida aún no está habilitada. Puedes continuar con la revisión manual.</p>}
    {status?.session && <p role="status">Último estado: {({ pending: 'Pendiente', review: 'En revisión', failed: 'Fallida', expired: 'Vencida' } as Record<string,string>)[status.session.state] ?? 'Desconocido'}.</p>}
    {status?.available && status.privacyUrl && <div className="space-y-4">
      <p>Proveedor: {status.provider}. Consulta su <a className="underline" href={status.privacyUrl} target="_blank" rel="noreferrer">aviso de privacidad</a> antes de continuar.</p>
      <label className="flex gap-3"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
      <span>Autorizo el tratamiento de mi documento y datos biométricos para verificar mi identidad mediante este proveedor.</span></label>
      <button className="rounded-lg bg-amber-400 px-4 py-2 text-black disabled:opacity-50" disabled={!consent || busy || status.session?.state === 'pending'} onClick={() => void start()}>Iniciar verificación</button>
      <button className="ml-3 underline" onClick={() => { setError(''); void refresh(); }}>Actualizar estado</button>
    </div>}
    {error && <p role="alert" className="text-red-300">{error}</p>}
  </main>;
}


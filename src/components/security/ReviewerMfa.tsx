'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export function ReviewerMfa() {
  const router = useRouter();
  const [factor, setFactor] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const client = createClient();
    Promise.all([client.auth.mfa.listFactors(), client.auth.mfa.getAuthenticatorAssuranceLevel()])
      .then(([factors, assurance]) => {
        if (!active) return;
        if (factors.error || assurance.error) { setError('No se pudo consultar el segundo factor.'); return; }
        setFactor(factors.data.totp.find(f => f.status === 'verified')?.id ?? null);
        setReady(assurance.data.currentLevel === 'aal2');
        setLoaded(true);
      }).catch(() => { if (active) setError('No se pudo consultar el segundo factor.'); });
    return () => { active = false; };
  }, []);
  async function enroll() {
    setBusy(true); setError('');
    try {
      const client = createClient();
      // Un intento previo abandonado deja un factor sin verificar que bloquea un nuevo enrolamiento: se descarta.
      const existing = await client.auth.mfa.listFactors();
      if (existing.error) throw new Error();
      for (const stale of existing.data.all.filter(f => f.factor_type === 'totp' && f.status === 'unverified')) {
        await client.auth.mfa.unenroll({ factorId: stale.id });
      }
      const { data, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `CTG One Revisión de identidad ${Date.now()}` });
      if (error || !data) throw new Error();
      setFactor(data.id);
      setSecret(data.totp.secret ?? null);
      const svg = data.totp.qr_code;
      setQr(svg.startsWith('data:image/') ? svg : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    } catch { setError('No se pudo configurar el factor.'); }
    finally { setBusy(false); }
  }
  async function verify() {
    if (!factor || !/^\d{6}$/.test(code)) return;
    setBusy(true); setError('');
    try {
      const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: factor, code });
      if (error) throw new Error();
      setCode(''); setQr(null); setSecret(null); setReady(true); router.refresh();
    } catch { setError('Código inválido o vencido. Inténtelo nuevamente.'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4">
    {error && <p role="alert">{error}</p>}
    {ready ? <Link className="text-accent underline" href="/admin/kyc">Ir a revisión KYC</Link> :
      loaded && !factor ? <button className="rounded border border-white/40 px-4 py-3" disabled={busy} onClick={enroll}>Configurar autenticador</button> :
      factor ? <form className="space-y-3" onSubmit={e => { e.preventDefault(); void verify(); }}>
        {qr && <img src={qr} alt="Código QR para configurar el autenticador" width={200} height={200} className="bg-white p-2" />}
        {secret && <p className="break-all text-sm">Si no puede escanear el QR, ingrese esta clave manualmente: <code>{secret}</code></p>}
        <label className="block">Código de seis dígitos
          <input className="accountFile" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
            value={code} onChange={e => setCode(e.target.value.replace(/[^0-9]/g, ''))} required />
        </label>
        <button className="rounded border border-white/40 px-4 py-3" disabled={busy || code.length !== 6}>Verificar código</button>
      </form> : null}
  </section>;
}

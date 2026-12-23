'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import styles from '@/components/dashboard/AreaPage.module.css';
import { enrollTotpFactor, mfaVerifyErrorMessage } from '@/lib/security/mfa-enrollment';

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
      const enrolled = await enrollTotpFactor(client.auth.mfa as Parameters<typeof enrollTotpFactor>[0], 'CTG One Revisión de identidad');
      setFactor(enrolled.factorId);
      setSecret(enrolled.secret);
      setQr(enrolled.qrSource);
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
    } catch (caught) { setError(mfaVerifyErrorMessage(caught)); }
    finally { setBusy(false); }
  }
  const step = ready ? 3 : factor ? 2 : 1;
  const steps = ['Configurar autenticador', 'Confirmar código', 'Acceso a revisión'];
  const input = 'mt-2 block min-h-12 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 text-center font-mono text-xl tracking-[.4em] text-white';
  const primary = 'min-h-12 rounded-xl bg-[rgb(var(--area-rgb))] px-5 font-semibold text-[#08111f] disabled:opacity-60';
  return <section className={`${styles.card} ${styles.rise} space-y-5 p-5 sm:p-8`} aria-label="Segundo factor de revisión de identidad">
    <ol className="flex flex-wrap gap-2 text-xs" aria-label="Progreso">
      {steps.map((label, i) => <li key={label} aria-current={step === i + 1 ? 'step' : undefined}
        className={`rounded-full border px-3 py-1 ${step > i + 1 ? 'border-emerald-400/40 text-emerald-300' : step === i + 1 ? 'border-[rgb(var(--area-rgb))] text-[rgb(var(--area-rgb))]' : 'border-white/15 text-white/55'}`}>
        {i + 1}. {label}
      </li>)}
    </ol>
    {error && <p role="alert" className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-amber-200">{error}</p>}
    {!loaded && !error && <p role="status" className="text-white/70">Consultando el segundo factor…</p>}
    {ready ? <div className="space-y-3">
      <p className="text-emerald-300" role="status">Segundo factor confirmado en esta sesión.</p>
      <Link className={`${primary} inline-flex items-center`} href="/admin/kyc">Ir a revisión KYC</Link>
    </div> :
      loaded && !factor ? <div className="space-y-3">
        <p className="text-white/75">Usará una aplicación autenticadora (por ejemplo Google Authenticator) para generar códigos de seis dígitos.</p>
        <button className={primary} disabled={busy} onClick={enroll}>Configurar autenticador</button>
      </div> :
      factor ? <form className="space-y-4" onSubmit={e => { e.preventDefault(); void verify(); }}>
        {qr && <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
          <img src={qr} alt="Código QR para configurar el autenticador" width={200} height={200} className="rounded-xl bg-white p-2" />
          {secret && <p className="break-all text-sm text-white/75">Si no puede escanear el QR, ingrese esta clave manualmente: <code className="text-white">{secret}</code></p>}
        </div>}
        {!qr && secret && <p className="break-all text-sm text-white/75">Si no puede escanear el QR, ingrese esta clave manualmente: <code className="text-white">{secret}</code></p>}
        <label className="block text-sm font-medium">Código de seis dígitos
          <input className={input} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
            value={code} onChange={e => setCode(e.target.value.replace(/[^0-9]/g, ''))} required />
        </label>
        <button className={primary} disabled={busy || code.length !== 6}>Verificar código</button>
      </form> : null}
  </section>;
}

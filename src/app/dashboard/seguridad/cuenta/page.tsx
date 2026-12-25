'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { KeyRound, UserX } from 'lucide-react';
import { strongPasswordError } from '@/lib/auth/client-policy';
import { AuthInput } from '@/components/auth/AuthInput';
import { Button } from '@/components/ui/Button';
import styles from '@/components/dashboard/AreaPage.module.css';
import security from '@/components/dashboard/SecurityVisual.module.css';

export default function AccountSecurityPage() {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => {
    void fetch('/api/account/deletion-request', { cache: 'no-store' }).then(r => r.ok ? r.json() : null)
      .then(data => setStatus(data?.status ?? null)).catch(() => {});
  }, []);

  async function change(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const problem = strongPasswordError(password, 'es');
    if (problem || password !== repeat || current === password) {
      setMessage(problem ?? 'Las contraseñas deben coincidir y ser diferentes de la actual.'); return;
    }
    setBusy(true); setMessage('');
    try {
      const r = await fetch('/api/account/password', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, password }) });
      if (!r.ok) { setMessage('No se pudo cambiar la contraseña. Verifica tu contraseña actual y tu sesión de seguridad.'); return; }
      setCurrent(''); setPassword(''); setRepeat('');
      window.location.assign('/iniciar-sesion?password_reset=success');
    } catch { setMessage('No se pudo completar la solicitud.'); } finally { setBusy(false); }
  }

  async function requestDeletion(event: React.FormEvent) {
    event.preventDefault();
    if (busy || confirmation !== 'ELIMINAR') return;
    setBusy(true); setMessage('');
    try {
      const r = await fetch('/api/account/deletion-request', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: deletePassword, confirmation }) });
      if (!r.ok) { setMessage('No se pudo registrar la solicitud. Verifica tu contraseña y sesión de seguridad.'); return; }
      setStatus('pending_review'); setDeletePassword(''); setConfirmation('');
      setMessage('Solicitud registrada para revisión. Te informaremos sobre la eliminación y los datos que deban conservarse.');
    } catch { setMessage('No se pudo completar la solicitud.'); } finally { setBusy(false); }
  }

  return <main data-area="identity" className={`${styles.page} min-h-screen bg-[#0b1015] px-4 py-10 text-white`}>
    <div className="mx-auto max-w-xl space-y-6">
      <Link href="/dashboard/seguridad/mfa" className="text-sm text-[#e3b653]">← Seguridad de la cuenta</Link>
      <h1 className="font-outfit text-3xl font-semibold">Seguridad y privacidad</h1>
      <div role="status" className="text-sm text-[#e3b653]">{message}</div>
      <form onSubmit={change} className={`${security.card} space-y-4 p-5`}>
        <div className={security.head}><span className={security.icon} aria-hidden="true"><KeyRound size={16} /></span>
          <h2 className="font-outfit text-xl font-semibold">Cambiar contraseña</h2></div>
        <AuthInput label="Contraseña actual" type="password" value={current} onChange={setCurrent} autoComplete="current-password" required />
        <AuthInput label="Nueva contraseña" type="password" value={password} onChange={setPassword} autoComplete="new-password" required />
        <AuthInput label="Confirmar nueva contraseña" type="password" value={repeat} onChange={setRepeat} autoComplete="new-password" required />
        <Button type="submit" loading={busy} variant="primary" size="md" fullWidth>Guardar contraseña</Button>
      </form>
      <form onSubmit={requestDeletion} className={`${security.card} ${security.danger} space-y-4 p-5`}>
        <div className={security.head}><span className={security.icon} aria-hidden="true"><UserX size={16} /></span>
          <h2 className="font-outfit text-xl font-semibold">Solicitar eliminación de cuenta</h2></div>
        <p className="text-sm text-white/70">La solicitud se revisará para identificar datos eliminables y registros que deban conservarse por obligaciones legales o financieras.</p>
        {status && <p className="text-sm text-[#e3b653]">Estado de solicitud: {status === 'pending_review' ? 'Pendiente de revisión' : status}</p>}
        <AuthInput label="Contraseña actual" type="password" value={deletePassword} onChange={setDeletePassword} autoComplete="current-password" required />
        <AuthInput label="Escribe ELIMINAR para confirmar la solicitud" value={confirmation} onChange={setConfirmation} required />
        <Button type="submit" disabled={busy || confirmation !== 'ELIMINAR' || status === 'pending_review'} variant="primary" size="md" fullWidth>Enviar solicitud de eliminación</Button>
      </form>
    </div>
  </main>;
}

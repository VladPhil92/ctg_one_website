'use client';

import { useEffect, useState } from 'react';
import { LifeBuoy } from 'lucide-react';
import { RecoveryProgress } from '@/components/dashboard/RecoveryProgress';
import styles from '@/components/dashboard/RecoveryVisual.module.css';

type Recovery = { id: string; status: string; reason: string; outcome?: string | null };
const labels: Record<string,string> = { open: 'Abierta', in_review: 'En revisión', closed: 'Cerrada',
  recovery_guidance: 'Orientación de recuperación', unable_to_verify: 'No fue posible verificar',
  resolved_externally: 'Resuelta por el equipo de soporte' };

export function IdentityRecoveryForm() {
  const [item, setItem] = useState<Recovery | null>(null);
  const [reason, setReason] = useState('duplicate_identity');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let active = true;
    fetch('/api/account/identity-recovery', { cache: 'no-store' }).then(async res => {
      const data = await res.json();
      if (!active) return;
      if (!res.ok) setMessage(data.error ?? 'No se pudo consultar la solicitud.');
      else setItem(data.request);
    }).catch(() => { if (active) setMessage('No se pudo consultar la solicitud.'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);
  async function submit() {
    setBusy(true); setMessage('');
    try {
      const res = await fetch('/api/account/identity-recovery', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'No se pudo registrar.');
      setItem(data.request); setMessage('Solicitud registrada.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Error de conexión.'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4">
    {message && <p role="status">{message}</p>}
    {item && <div className={styles.card}>
      <div className={styles.head}><span className={styles.icon} aria-hidden="true"><LifeBuoy size={16} /></span>
        <p className="m-0">Estado: <span className={styles.chip}>{labels[item.status] ?? item.status}{item.outcome ? ' · ' + (labels[item.outcome] ?? item.outcome) : ''}</span></p></div>
      <RecoveryProgress status={item.status} />
    </div>}
    {(!item || item.status === 'closed') && <form className={`${styles.card} space-y-3`} onSubmit={e => { e.preventDefault(); void submit(); }}>
      <label className={styles.field}>Motivo
        <select className={styles.select} value={reason} onChange={e => setReason(e.target.value)}>
          <option value="duplicate_identity">Documento vinculado a otra cuenta</option>
          <option value="lost_email">Sin acceso al correo anterior</option>
          <option value="other">Otro motivo</option>
        </select>
      </label>
      <button className={styles.submit} disabled={busy}>Solicitar revisión</button>
    </form>}
  </section>;
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Clock3, RefreshCw } from 'lucide-react';
import { isTopupClaimsView, topupStateCopy, type TopupClaimsView } from '@/lib/account/topup-claims';
import { EmptyState } from '@/components/dashboard/AreaIllustrations';
import { TopupProgress } from '@/components/dashboard/TopupProgress';
import styles from '@/components/dashboard/TopupVisual.module.css';

const cop = (cents: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(cents / 100);
const day = (iso: string) => new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'America/Bogota' }).format(new Date(iso));

export function TopupClaimsStatus({ userId, refreshKey = 0 }: { userId: string | null; refreshKey?: number }) {
  // Results are keyed by owner so a different signed-in user never sees a stale view.
  const [result, setResult] = useState<{ owner: string; view: TopupClaimsView | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(n => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    if (!userId) return () => controller.abort();
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/topups', { cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
        const body: unknown = await response.json();
        if (!response.ok || !isTopupClaimsView(body, userId)) throw new Error('Invalid top-up claims');
        if (!controller.signal.aborted) setResult({ owner: userId, view: body });
      } catch { if (!controller.signal.aborted) setResult({ owner: userId, view: null }); }
    })();
    return () => controller.abort();
  }, [userId, attempt, refreshKey]);

  if (!userId) return null;
  const current = result?.owner === userId ? result : null;
  const view = current?.view ?? null;
  const error = current !== null && current.view === null;
  return (
    <section className="accountPanel" aria-labelledby="topup-claims-title">
      <div className="accountPanelHeader">
        <div>
          <p className="accountMicro">Seguimiento</p>
          <h2 id="topup-claims-title">Tus recargas</h2>
          <p>El monto en verificación no forma parte de tu saldo disponible hasta que se acredite.</p>
        </div>
        <button type="button" onClick={refresh} className="accountNode" aria-label="Actualizar recargas"><RefreshCw size={17} /></button>
      </div>
      {error && <p className="accountError" role="alert">No pudimos cargar tus recargas. Intenta de nuevo.</p>}
      {!error && !view && <output aria-live="polite">Cargando…</output>}
      {view && view.pendingCents > 0 && (
        <output className="accountNotice"><Clock3 size={17} /><div><strong>En verificación: {cop(view.pendingCents)}</strong><p>Se sumará a tu Saldo CTG cuando se confirme el movimiento en el banco.</p></div></output>
      )}
      {view && view.claims.length === 0 && (
        <div className={styles.money}><EmptyState kind="wallet" title="Aún no has registrado recargas."><p className="text-xs text-white/55">Cuando envíes un comprobante, aquí verás cada paso hasta que se acredite.</p></EmptyState></div>
      )}
      {view && view.claims.length > 0 && (
        <ul className="accountList">
          {view.claims.map(claim => {
            const copy = topupStateCopy(claim.state);
            return (
              <li key={claim.id} data-state={claim.state} className={styles.claim}>
                <div className={styles.claimTop}>
                  <strong className={styles.amount}>{cop(claim.amountCents)}</strong>
                  <span className={`${styles.money} ${styles.chip}`} data-state={claim.state}>{copy.label}</span>
                </div>
                <TopupProgress state={claim.state} />
                <p>{day(claim.createdAt)} · Ref. {claim.reference}</p>
                <p>{copy.detail}</p>
                {claim.rejectionReason && <p>Motivo: {claim.rejectionReason}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

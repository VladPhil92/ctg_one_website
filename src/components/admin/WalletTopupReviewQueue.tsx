'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatCents } from '@/lib/format';
import { AdminPanel, EmptyState, ErrorNotice, Notice, StatusChip, StatusSteps, btn, type StepState } from './AdminPageUi';

const RAIL_LABELS: Record<string, string> = {
  bank_transfer: 'Transferencia bancaria',
  bre_b_qr: 'QR / Bre-B',
};

export interface WalletTopupReviewRow {
  id: string;
  user_id: string;
  transaction_id: string;
  rail: string;
  amount_cents: number;
  external_reference: string;
  normalized_reference: string;
  state: 'submitted' | 'verified';
  proofSignedUrl: string | null;
  proof_original_name: string | null;
  proof_mime: string;
  verification_notes: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
  profile: { email: string; full_name: string | null } | null;
}

export function WalletTopupReviewQueue({
  claims,
  currentAdminId,
  canSelfReconcile = false,
}: {
  claims: WalletTopupReviewRow[];
  currentAdminId: string;
  // True only when single-operator mode is active and the viewer is SUPER_ADMIN (the database enforces both).
  canSelfReconcile?: boolean;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const postAction = async (
    claimId: string,
    action: 'verify' | 'reconcile' | 'reject',
    body: Record<string, string>,
  ) => {
    setError(null);
    setPendingId(claimId);
    try {
      const response = await fetch(`/api/admin/wallet-topups/${claimId}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error ?? 'No se pudo actualizar la recarga');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la recarga');
    } finally {
      setPendingId(null);
    }
  };

  const verify = async (claim: WalletTopupReviewRow) => {
    const notes = window.prompt(
      `Confirma que Bancolombia/Bre-B muestra un ingreso real por ${formatCents(claim.amount_cents)} con referencia ${claim.external_reference}.\n\nNotas de verificación (opcional):`,
      '',
    );
    if (notes === null) return;
    await postAction(claim.id, 'verify', notes.trim() ? { notes: notes.trim() } : {});
  };

  const reconcile = async (claim: WalletTopupReviewRow) => {
    const selfReconcile = claim.verified_by === currentAdminId;
    if (selfReconcile && !canSelfReconcile) {
      setError('La persona que verificó el pago no puede conciliar la misma recarga. Se requiere un segundo administrador.');
      return;
    }

    const confirmed = window.confirm(
      selfReconcile
        ? `Modo operador único ACTIVO: tú verificaste y ahora concilias esta recarga. Quedará marcada como auto-conciliada en auditoría.\n\nEsta acción acreditará ${formatCents(claim.amount_cents)} al Saldo CTG del usuario. ¿Confirmas la conciliación?`
        : `Esta acción acreditará ${formatCents(claim.amount_cents)} al Saldo CTG del usuario. ¿Confirmas la conciliación?`,
    );
    if (!confirmed) return;

    await postAction(claim.id, 'reconcile', {});
  };

  const reject = async (claim: WalletTopupReviewRow) => {
    const reason = window.prompt('Motivo del rechazo (mínimo 3 caracteres):');
    if (!reason?.trim()) return;
    await postAction(claim.id, 'reject', { reason: reason.trim() });
  };

  if (claims.length === 0) {
    return <EmptyState href="/admin/depositos" title="Todo al día" text="No hay recargas pendientes de validación o conciliación." />;
  }

  return (
    <div className="space-y-4">
      {error && <ErrorNotice>{error}</ErrorNotice>}

      <ul className="space-y-4">
      {claims.map((claim) => {
        const waitingForSecondAdmin = claim.state === 'verified' && claim.verified_by === currentAdminId && !canSelfReconcile;
        const steps: Array<{ label: string; state: StepState }> = [
          { label: 'Comprobante', state: 'done' },
          { label: 'Verificación en banco', state: claim.state === 'verified' ? 'done' : 'current' },
          { label: 'Conciliación', state: claim.state === 'verified' ? 'current' : 'todo' },
        ];

        return (
          <AdminPanel as="li" key={claim.id} href="/admin/depositos" title={claim.profile?.full_name ?? 'Usuario CTG One'}
            hint={<>{claim.profile?.email ?? claim.user_id} · {new Date(claim.created_at).toLocaleString('es-CO')} · {RAIL_LABELS[claim.rail] ?? claim.rail}</>}
            aside={<div className="text-right">
              <p className="text-2xl font-outfit font-semibold tabular-nums text-white">{formatCents(claim.amount_cents)}</p>
              <div className="mt-1 flex justify-end">
                {claim.state === 'verified'
                  ? <StatusChip tone="review">Pago verificado · falta conciliación</StatusChip>
                  : <StatusChip tone="pending">Comprobante recibido · falta verificación</StatusChip>}
              </div>
            </div>}>
            <StatusSteps href="/admin/depositos" label={`Avance de la recarga de ${claim.profile?.full_name ?? 'usuario'}`} steps={steps} />

            <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div><dt className="text-[10px] uppercase tracking-wider text-text-dim">Referencia declarada</dt><dd className="font-mono">{claim.external_reference}</dd></div>
              <div><dt className="text-[10px] uppercase tracking-wider text-text-dim">Referencia normalizada</dt><dd className="font-mono">{claim.normalized_reference}</dd></div>
              <div className="sm:col-span-2"><dt className="text-[10px] uppercase tracking-wider text-text-dim">Transaction ID</dt><dd className="font-mono break-all">{claim.transaction_id}</dd></div>
              {claim.proof_original_name && <div><dt className="text-[10px] uppercase tracking-wider text-text-dim">Archivo</dt><dd>{claim.proof_original_name} ({claim.proof_mime})</dd></div>}
              {claim.verified_at && <div><dt className="text-[10px] uppercase tracking-wider text-text-dim">Verificado</dt><dd>{new Date(claim.verified_at).toLocaleString('es-CO')}</dd></div>}
              {claim.verification_notes && <div className="sm:col-span-2"><dt className="text-[10px] uppercase tracking-wider text-text-dim">Notas</dt><dd>{claim.verification_notes}</dd></div>}
            </dl>
            {claim.proofSignedUrl && (
              <p className="mt-3">
                <a href={claim.proofSignedUrl} target="_blank" rel="noopener noreferrer" className={btn('neutral')}>
                  Ver comprobante
                </a>
              </p>
            )}

            {waitingForSecondAdmin && (
              <div className="mt-4"><Notice tone="info">
                El pago ya fue verificado por tu usuario administrador. La acreditación requiere que un segundo administrador concilie la recarga.
              </Notice></div>
            )}

            <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-4">
              {claim.state === 'submitted' ? (
                <>
                  <button type="button" className={btn('primary')} onClick={() => { void verify(claim); }} disabled={pendingId === claim.id}>
                    Verificar pago en banco
                  </button>
                  <button type="button" className={btn('warn')} onClick={() => { void reject(claim); }} disabled={pendingId === claim.id}>
                    Rechazar
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className={btn('primary')} onClick={() => { void reconcile(claim); }} disabled={pendingId === claim.id || waitingForSecondAdmin}>
                    Conciliar y acreditar Saldo CTG
                  </button>
                  <button type="button" className={btn('warn')} onClick={() => { void reject(claim); }} disabled={pendingId === claim.id}>
                    Rechazar
                  </button>
                </>
              )}
            </div>
          </AdminPanel>
        );
      })}
      </ul>
    </div>
  );
}

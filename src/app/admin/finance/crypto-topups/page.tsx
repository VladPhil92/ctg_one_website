'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { RefreshCw } from 'lucide-react';
import { AdminPageHeader, EmptyState, StatusChip } from '@/components/admin/AdminPageUi';

const NOTE_MIN = 10;
const DECIMAL_AMOUNT = /^\d{1,22}(\.\d{1,18})?$/;

type Readiness = {
  assets: { asset: string; offered: boolean; validationReady: boolean; missing: string[] }[];
  optional: { name: string; set: boolean; effect: string }[];
};

type Claim = {
  id: string;
  user_label: string;
  asset: string;
  network: string;
  destination_address: string;
  amount_cents: number;
  crypto_amount_expected: number | string;
  onchain_received_amount: number | string | null;
  normalized_tx_hash: string;
  state: string;
  confirmations: number;
  settlement_binding: string;
  validation_data: Record<string, unknown> | null;
  rejection_reason: string | null;
  created_at: string;
};

const STATE_LABELS: Record<string, string> = {
  manual_review: 'Revisión manual',
  confirming: 'Confirmando en cadena',
  submitted: 'Recibida',
  confirmed: 'Acreditada',
  rejected: 'Rechazada',
};

const ERRORS: Record<string, string> = {
  UNAUTHORIZED: 'Sesión expirada. Inicia sesión de nuevo.',
  FORBIDDEN: 'Solo SUPER_ADMIN puede operar esta cola.',
  MFA_REQUIRED: 'Acreditar o rechazar exige verificación en dos pasos (MFA) en esta sesión.',
  NOTE_REQUIRED: `El motivo es obligatorio (mínimo ${NOTE_MIN} caracteres).`,
  AMOUNT_INVALID: 'Monto recibido inválido. Usa solo dígitos y punto decimal.',
  CRYPTO_TOPUP_RECEIVED_AMOUNT_INSUFFICIENT: 'El monto recibido es menor al esperado. No se acredita un pago incompleto; rechaza la recarga o espera el saldo faltante.',
  CRYPTO_TOPUP_NOT_IN_MANUAL_REVIEW: 'Solo se concilian recargas en revisión manual.',
  CRYPTO_TOPUP_CLAIM_REJECTED: 'La recarga ya fue rechazada.',
  CRYPTO_TOPUP_COMPATIBILITY_CACHE_DRIFT: 'El saldo del usuario no cuadra con el libro mayor. Revisa Wallet Health antes de acreditar.',
};

function fmtCop(cents: number) {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(cents / 100);
}

function explorerUrl(claim: Claim) {
  const hash = claim.normalized_tx_hash;
  if (claim.asset === 'BTC') return `https://blockstream.info/tx/${hash}`;
  if (claim.asset === 'ETH') return `https://etherscan.io/tx/${hash}`;
  return `https://bscscan.com/tx/${hash}`;
}

export default function CryptoTopupsPage() {
  const [pending, setPending] = useState<Claim[]>([]);
  const [recent, setRecent] = useState<Claim[]>([]);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [received, setReceived] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/admin/wallet/crypto-topups', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo leer la cola.');
      setPending(body.pending ?? []);
      setRecent(body.recent ?? []);
      setReadiness(body.readiness ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la cola.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const act = async (claim: Claim, action: 'reconcile' | 'reject') => {
    const note = (notes[claim.id] ?? '').trim();
    const amount = (received[claim.id] ?? '').trim();
    if (note.length < NOTE_MIN) { setError(ERRORS.NOTE_REQUIRED); return; }
    if (action === 'reconcile' && !DECIMAL_AMOUNT.test(amount)) { setError(ERRORS.AMOUNT_INVALID); return; }
    const ok = window.confirm(action === 'reconcile'
      ? `Acreditar ${fmtCop(claim.amount_cents)} al Saldo CTG de ${claim.user_label}?\n\nConfirmaste en el explorador que la transacción llegó a TU dirección con ${amount} ${claim.asset}.`
      : `Rechazar la recarga de ${fmtCop(claim.amount_cents)} de ${claim.user_label}? No se acredita saldo.`);
    if (!ok) return;
    setBusy(claim.id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/wallet/crypto-topups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimId: claim.id, action, note, ...(action === 'reconcile' ? { receivedAmount: amount } : {}) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo completar la acción.');
      setMessage(action === 'reconcile' ? 'Recarga acreditada y registrada en el libro mayor.' : 'Recarga rechazada.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
    }
    setBusy(null);
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        href="/admin/finance/crypto-topups"
        title="Recargas en cripto"
        stats={[{ label: 'Pendientes', value: pending.length, tone: pending.length > 0 ? 'pending' : 'success' }]}
        description={<>
          Recargas que la validación automática no pudo acreditar (dirección compartida, red sin configurar o diferencia de datos).
          Antes de acreditar, abre el explorador, confirma que la transacción llegó a tu dirección, con el activo y el monto correctos,
          y escribe el monto recibido. Un pago incompleto nunca se acredita. Cada acción exige MFA y queda en auditoría.
        </>}
      />

      {(message || error) && (
        <div role="status" className="rounded-xl border px-4 py-3 text-sm"
          style={{ borderColor: error ? 'rgba(239,68,68,.3)' : 'rgba(34,197,94,.25)', background: error ? 'rgba(239,68,68,.06)' : 'rgba(34,197,94,.05)', color: error ? '#fca5a5' : '#86efac' }}>
          {error ?? message}
        </div>
      )}

      {readiness && (
        <section aria-label="Estado de la validación en cadena" className="rounded-2xl border border-white/10 p-5 space-y-3" style={{ background: 'rgba(255,255,255,.02)' }}>
          <h2 className="text-sm font-semibold text-white">Validación automática en cadena</h2>
          <p className="text-xs text-text-muted">
            Si un activo no está listo, sus recargas igual llegan a esta cola y las concilias a mano. La acreditación automática además exige una dirección propia por usuario;
            mientras no existan, toda recarga pasa por aquí.
          </p>
          <ul className="space-y-1.5 text-sm">
            {readiness.assets.map(item => (
              <li key={item.asset} className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-white w-12">{item.asset}</span>
                <StatusChip tone={item.validationReady ? 'success' : 'pending'}>{item.validationReady ? 'Lista' : 'Falta configurar'}</StatusChip>
                {!item.offered && <span className="text-xs text-text-dim">No se ofrece a los usuarios</span>}
                {item.missing.length > 0 && <span className="text-xs text-text-muted">Falta: <span className="font-mono">{item.missing.join(', ')}</span></span>}
              </li>
            ))}
          </ul>
          <ul className="space-y-1 text-xs text-text-muted">
            {readiness.optional.map(item => (
              <li key={item.name}><span className="font-mono">{item.name}</span>: {item.set ? 'configurada' : 'sin configurar'}. {item.effect}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex justify-end">
        <Button onClick={() => void load()} variant="secondary" size="sm"><RefreshCw size={14} /> Actualizar</Button>
      </div>

      <section className="space-y-4">
        {pending.map(claim => (
          <article key={claim.id} className="rounded-2xl border border-white/10 p-5 space-y-3" style={{ borderLeft: `3px solid ${claim.state === 'manual_review' ? '#F5B946' : '#6EA8FE'}`, background: 'linear-gradient(160deg, rgba(61,220,151,.05), rgba(255,255,255,.012) 60%)' }}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-white font-medium">{claim.user_label}</p>
                <p className="flex flex-wrap items-center gap-2 text-xs text-text-dim">{new Date(claim.created_at).toLocaleString('es-CO')} <StatusChip tone={claim.state === 'manual_review' ? 'pending' : 'review'}>{STATE_LABELS[claim.state] ?? claim.state}</StatusChip></p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-outfit font-semibold text-white">{fmtCop(claim.amount_cents)}</p>
                <p className="text-xs text-text-muted">Esperado: {String(claim.crypto_amount_expected)} {claim.asset} ({claim.network})</p>
              </div>
            </div>
            <dl className="text-xs space-y-1 text-text-muted">
              <div>Hash: <span className="font-mono break-all">{claim.normalized_tx_hash}</span> · <a className="text-accent hover:underline" href={explorerUrl(claim)} target="_blank" rel="noopener noreferrer">Ver en explorador</a></div>
              <div>Dirección destino: <span className="font-mono break-all">{claim.destination_address}</span></div>
              <div>Vinculación: {claim.settlement_binding === 'claimant-specific-address' ? 'Dirección individual' : 'Dirección compartida del operador'} · Confirmaciones: {claim.confirmations}</div>
              {claim.validation_data && Object.keys(claim.validation_data).length > 0 && (
                <div>Detalle de validación: <span className="font-mono break-all">{JSON.stringify(claim.validation_data).slice(0, 400)}</span></div>
              )}
            </dl>
            {claim.state === 'manual_review' ? (
              <div className="grid sm:grid-cols-2 gap-3 pt-2">
                <label className="text-[9px] uppercase tracking-[.18em] text-text-dim">Monto recibido ({claim.asset})
                  <input value={received[claim.id] ?? ''} onChange={e => setReceived(v => ({ ...v, [claim.id]: e.target.value }))}
                    inputMode="decimal" placeholder="0.00000000"
                    className="mt-1 w-full rounded-xl px-3 py-2 bg-black/30 border border-white/10 text-white text-sm font-mono normal-case tracking-normal" />
                </label>
                <label className="text-[9px] uppercase tracking-[.18em] text-text-dim">Motivo / verificación (mín. {NOTE_MIN})
                  <input value={notes[claim.id] ?? ''} onChange={e => setNotes(v => ({ ...v, [claim.id]: e.target.value }))} maxLength={500}
                    className="mt-1 w-full rounded-xl px-3 py-2 bg-black/30 border border-white/10 text-white text-sm normal-case tracking-normal" />
                </label>
                <div className="sm:col-span-2 flex gap-3 justify-end">
                  <Button variant="secondary" size="sm" disabled={busy === claim.id} onClick={() => void act(claim, 'reject')}>Rechazar</Button>
                  <Button size="sm" disabled={busy === claim.id} onClick={() => void act(claim, 'reconcile')}>Acreditar al Saldo CTG</Button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-text-dim">Esta recarga sigue en validación automática; solo se concilia manualmente si pasa a revisión manual.</p>
            )}
          </article>
        ))}
        {!pending.length && <EmptyState href="/admin/finance/crypto-topups" title="Todo al día" text="No hay recargas en cripto pendientes." />}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[.02] overflow-hidden">
        <div className="p-5 border-b border-white/[.07]"><h2 className="text-xl font-outfit font-semibold">Últimas resueltas</h2></div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[9px] uppercase tracking-[.12em] text-text-dim">
              <tr><th className="p-4">Fecha</th><th className="p-4">Usuario</th><th className="p-4">Monto</th><th className="p-4">Estado</th><th className="p-4">Detalle</th></tr>
            </thead>
            <tbody>
              {recent.map(claim => (
                <tr key={claim.id} className="border-t border-white/[.06]">
                  <td className="p-4 whitespace-nowrap">{new Date(claim.created_at).toLocaleString('es-CO')}</td>
                  <td className="p-4">{claim.user_label}</td>
                  <td className="p-4">{fmtCop(claim.amount_cents)}</td>
                  <td className="p-4"><StatusChip tone={claim.state === 'confirmed' ? 'success' : claim.state === 'rejected' ? 'danger' : claim.state === 'manual_review' ? 'pending' : 'review'}>{STATE_LABELS[claim.state] ?? claim.state}</StatusChip></td>
                  <td className="p-4 text-text-muted">{claim.rejection_reason ?? claim.asset}</td>
                </tr>
              ))}
              {!recent.length && <tr><td colSpan={5} className="p-6 text-text-dim">Sin registros.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

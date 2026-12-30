'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatCents } from '@/lib/format';

type Limits = {
  minAmountCents: number; maxPerRequestCents: number; maxPer24hCents: number; maxPer30dCents: number;
  destinationCooldownHours: number; requestExpiryDays: number;
};
type Row = { id: string; amountCents: number; status: string; destinationMasked: string; expiresAt: string; createdAt: string; paidAt: string | null; note: string | null };
type State = {
  open: boolean; limits: Limits | null;
  destination: { masked: string; verified: boolean; cooldownEndsAt: string | null } | null;
  requests: Row[];
};

const STATUS_ES: Record<string, string> = {
  REQUESTED: 'En revisión', APPROVED: 'Aprobado, en proceso de pago', PAID: 'Pagado',
  REJECTED: 'Rechazado', CANCELLED: 'Cancelado', EXPIRED: 'Vencido', FAILED: 'Pago no completado',
};

const ERRORS: Record<string, string> = {
  UNAUTHORIZED: 'Tu sesión expiró. Inicia sesión de nuevo.',
  WITHDRAWAL_DISABLED: 'Los retiros del Saldo CTG todavía no están habilitados.',
  WITHDRAWAL_POLICY_NOT_ENFORCED: 'Los retiros del Saldo CTG todavía no están habilitados.',
  HOLD_DISABLED: 'Los retiros del Saldo CTG todavía no están habilitados.',
  WITHDRAWAL_KYC_REQUIRED: 'Necesitas la verificación de identidad (KYC) completa para retirar.',
  WITHDRAWAL_DESTINATION_REQUIRED: 'Registra primero tu cuenta de destino.',
  WITHDRAWAL_DESTINATION_UNVERIFIED: 'Tu cuenta de destino aún está pendiente de verificación por CTG One.',
  WITHDRAWAL_DESTINATION_COOLDOWN: 'Cambiaste tu destino hace poco. Debes esperar el plazo de seguridad antes de retirar.',
  WITHDRAWAL_DESTINATION_LOCKED: 'No puedes cambiar el destino mientras tengas un retiro pendiente.',
  WITHDRAWAL_DESTINATION_INVALID: 'Escribe el destino enmascarado, por ejemplo Bancolombia ****1234. No escribas el número completo.',
  WITHDRAWAL_BELOW_MINIMUM: 'El monto es menor al mínimo permitido.',
  WITHDRAWAL_ABOVE_REQUEST_LIMIT: 'El monto supera el máximo por solicitud.',
  WITHDRAWAL_ABOVE_24H_LIMIT: 'Con este retiro superarías tu límite de 24 horas.',
  WITHDRAWAL_ABOVE_30D_LIMIT: 'Con este retiro superarías tu límite de 30 días.',
  HOLD_INSUFFICIENT: 'Tu saldo disponible no alcanza para ese monto.',
  HOLD_WALLET_MISSING: 'Tu billetera aún no tiene saldo disponible.',
  WITHDRAWAL_REPLAY_CONFLICT: 'Esa solicitud ya existe con otro monto. Intenta de nuevo.',
  WITHDRAWAL_NOT_CANCELLABLE: 'Esta solicitud ya no se puede cancelar.',
  INVALID_REQUEST: 'Revisa los datos ingresados.',
};

const fmt = (value: string | null) => (value ? new Date(value).toLocaleString('es-CO') : '—');
const newKey = () => `wd-${crypto.randomUUID()}`;

type Props = { availableCents: number | null; onChanged?: () => void };

export function WalletWithdrawalPanel({ availableCents, onChanged }: Props) {
  const [state, setState] = useState<State | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [masked, setMasked] = useState('');
  const [amount, setAmount] = useState('');
  // One idempotency key per attempt: a double click or a retry after a network error never creates two withdrawals.
  const requestKey = useRef<string>(newKey());

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/wallet/withdrawals', { cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      const body = (await res.json()) as State;
      setState(body);
      setLoadError(false);
      setMasked(prev => prev || body.destination?.masked || '');
    } catch {
      setLoadError(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const post = async (payload: Record<string, unknown>, ok: string, onDone?: () => void) => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const res = await fetch('/api/wallet/withdrawals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo completar la acción. Intenta de nuevo.');
      setMessage(ok);
      onDone?.();
      await load();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la acción. Intenta de nuevo.');
    }
    setBusy(false);
  };

  const saveDestination = () => post({ action: 'set_destination', masked: masked.trim() },
    'Destino registrado. CTG One lo verificará antes de habilitar tu primer retiro; guarda solo la referencia enmascarada.');

  const requestWithdrawal = () => {
    const pesos = Number(amount.replace(/[^\d.]/g, ''));
    const cents = Math.round(pesos * 100);
    if (!Number.isFinite(pesos) || cents <= 0) { setError('Ingresa un monto de retiro válido.'); return; }
    if (availableCents !== null && cents > availableCents) { setError('El monto supera tu saldo disponible.'); return; }
    void post({ action: 'request', amountCents: cents, requestKey: requestKey.current },
      'Solicitud creada. El monto queda reservado hasta que se pague, se rechace o la canceles.',
      () => { setAmount(''); requestKey.current = newKey(); });
  };

  const cancel = (id: string) => post({ action: 'cancel', requestId: id }, 'Solicitud cancelada. El saldo reservado volvió a estar disponible.');

  const hasOpen = (state?.requests ?? []).some(r => r.status === 'REQUESTED' || r.status === 'APPROVED');
  const dest = state?.destination ?? null;
  const cooldownActive = dest?.cooldownEndsAt ? new Date(dest.cooldownEndsAt).getTime() > Date.now() : false;
  const limits = state?.limits ?? null;

  return (
    <section aria-labelledby="wallet-withdraw-title" className="rounded-2xl border border-white/10 bg-white/[.03] p-5 mb-6">
      <p className="text-[9px] tracking-[.2em] text-white/55">RETIROS</p>
      <h2 id="wallet-withdraw-title" className="text-xl font-semibold mt-1">Retirar saldo disponible</h2>
      <p className="text-xs text-white/55 mt-2 leading-5 max-w-2xl">
        Puedes retirar tu saldo disponible a una cuenta propia. El capital invertido, los fondos en revisión y los reservados no se pueden retirar.
        El saldo se descuenta únicamente cuando el pago queda confirmado con una referencia bancaria.
      </p>

      {loadError && <p role="alert" className="text-xs text-red-200 mt-4">No pudimos cargar tus retiros. Intenta sincronizar de nuevo.</p>}
      {(error || message) && (
        <p role="status" className="rounded-lg border px-3 py-2 text-xs mt-4"
          style={{ borderColor: error ? 'rgba(239,68,68,.25)' : 'rgba(201,169,98,.25)', color: error ? '#fca5a5' : '#c9a962' }}>{error ?? message}</p>
      )}

      {state && !state.open && (
        <p className="text-xs text-amber-200/80 mt-4">Los retiros del Saldo CTG todavía no están habilitados. Puedes dejar registrada tu cuenta de destino para que CTG One la verifique con anticipación.</p>
      )}

      <div className="grid lg:grid-cols-2 gap-4 mt-5">
        <div className="rounded-xl border border-white/[.07] p-4">
          <p className="text-[10px] tracking-[.14em] text-white/55">CUENTA DE DESTINO</p>
          <label className="block text-xs text-white/70 mt-3">Referencia enmascarada
            <input value={masked} onChange={e => setMasked(e.target.value)} disabled={hasOpen} maxLength={80} placeholder="Bancolombia ****1234"
              className="mt-1.5 w-full rounded-xl px-3 py-2.5 bg-white/[.03] border border-white/10 text-white text-sm disabled:opacity-50" />
          </label>
          <p className="text-[10px] text-white/45 mt-2 leading-4">No escribas el número completo. Debe ser una cuenta o llave a tu nombre.</p>
          <button type="button" onClick={() => void saveDestination()} disabled={busy || hasOpen || masked.trim().length < 4}
            className="mt-3 min-h-11 px-4 rounded-xl border border-white/15 text-xs hover:border-white/30 disabled:opacity-40">Guardar destino</button>
          {hasOpen && <p className="text-[10px] text-amber-200/75 mt-2">El destino queda fijo mientras tengas un retiro pendiente.</p>}
          {dest && (
            <p className="text-[11px] mt-3 text-white/70">
              {dest.verified ? 'Verificado por CTG One' : 'Pendiente de verificación por CTG One'}
              {dest.verified && cooldownActive ? ` · disponible para retirar desde ${fmt(dest.cooldownEndsAt)}` : ''}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-white/[.07] p-4">
          <p className="text-[10px] tracking-[.14em] text-white/55">NUEVA SOLICITUD</p>
          <p className="text-xs text-white/70 mt-3">Disponible: <span className="font-semibold text-white">{availableCents === null ? '—' : formatCents(availableCents, 'COP')}</span></p>
          <label className="block text-xs text-white/70 mt-3">Monto en COP
            <input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="500000" disabled={!state?.open}
              className="mt-1.5 w-full rounded-xl px-3 py-2.5 bg-white/[.03] border border-white/10 text-white text-sm disabled:opacity-50" />
          </label>
          {limits && (
            <p className="text-[10px] text-white/45 mt-2 leading-4">
              Mínimo {formatCents(limits.minAmountCents, 'COP')} · máximo por solicitud {formatCents(limits.maxPerRequestCents, 'COP')} ·
              por 24 horas {formatCents(limits.maxPer24hCents, 'COP')} · por 30 días {formatCents(limits.maxPer30dCents, 'COP')}.
              La solicitud vence a los {limits.requestExpiryDays} días si nadie la revisa.
            </p>
          )}
          <button type="button" onClick={requestWithdrawal} disabled={busy || !state?.open || !dest || !dest.verified || cooldownActive || !amount.trim()}
            className="mt-3 min-h-11 px-4 rounded-xl border border-accent/40 bg-accent/10 text-xs text-accent disabled:opacity-40">Solicitar retiro</button>
          {state?.open && (!dest || !dest.verified) && <p className="text-[10px] text-amber-200/75 mt-2">Necesitas una cuenta de destino verificada.</p>}
          {state?.open && dest?.verified && cooldownActive && <p className="text-[10px] text-amber-200/75 mt-2">Plazo de seguridad por cambio de destino hasta {fmt(dest.cooldownEndsAt)}.</p>}
        </div>
      </div>

      {(state?.requests ?? []).length > 0 && (
        <div className="mt-6 border-t border-white/[.07] pt-5">
          <p className="text-[10px] tracking-[.14em] text-white/55 mb-3">TUS SOLICITUDES</p>
          <div className="space-y-2">
            {state!.requests.slice(0, 10).map(r => (
              <div key={r.id} className="grid grid-cols-[1fr_auto] gap-4 rounded-lg border border-white/[.06] px-3 py-3">
                <div>
                  <p className="text-sm">{formatCents(r.amountCents, 'COP')} <span className="text-white/45 text-[11px]">→ {r.destinationMasked}</span></p>
                  <p className="text-[10px] text-white/45 mt-1">{fmt(r.createdAt)}{r.status === 'REQUESTED' ? ` · vence ${fmt(r.expiresAt)}` : ''}{r.paidAt ? ` · pagado ${fmt(r.paidAt)}` : ''}</p>
                  {r.note && <p className="text-[10px] text-white/55 mt-1">{r.note}</p>}
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-[.1em] text-accent">{STATUS_ES[r.status] ?? r.status}</p>
                  {r.status === 'REQUESTED' && (
                    <button type="button" disabled={busy} onClick={() => void cancel(r.id)} className="min-h-11 text-[10px] uppercase tracking-[.1em] text-amber-200/85 underline">Cancelar solicitud</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

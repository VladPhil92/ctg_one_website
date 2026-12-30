'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { BadgeCheck, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';

const REASON_MIN = 10;

type Gate = { enabled: boolean; requireSeparatePayer: boolean; reason: string | null; changedAt: string | null; policyEnforced: boolean; holdGateEnabled: boolean };
type OpenRow = {
  id: string; userId: string; person: string | null; kyc: string | null; amountCents: number; status: 'REQUESTED' | 'APPROVED';
  destinationMasked: string; expiresAt: string; createdAt: string; reviewedBy: string | null; reviewedAt: string | null; reviewedByMe: boolean;
};
type RecentRow = { id: string; person: string | null; amountCents: number; status: string; destinationMasked: string; externalReference: string | null; paidAt: string | null; createdAt: string; note: string | null };
type DestinationRow = { userId: string; person: string | null; kyc: string | null; masked: string; fingerprint: string; changedAt: string };
type State = {
  role: string; gate: Gate; open: OpenRow[]; recent: RecentRow[]; destinations: DestinationRow[];
  reconciliation: Record<string, number> | null;
};

const ERRORS: Record<string, string> = {
  FORBIDDEN: 'No tienes permiso para esta acción.',
  UNAUTHORIZED: 'Sesión expirada. Inicia sesión de nuevo.',
  WITHDRAWAL_ACTOR_FORBIDDEN: 'Solo SUPER_ADMIN o FINANCE_ADMIN pueden operar retiros.',
  WITHDRAWAL_SELF_REVIEW: 'No puedes revisar tu propio retiro ni verificar tu propio destino.',
  WITHDRAWAL_REASON_REQUIRED: `El motivo es obligatorio (mínimo ${REASON_MIN} caracteres).`,
  WITHDRAWAL_REFERENCE_INVALID: 'La referencia bancaria o la fecha de pago no son válidas.',
  WITHDRAWAL_DESTINATION_UNVERIFIED: 'El destino no está verificado. Verifícalo antes de aprobar.',
  WITHDRAWAL_DESTINATION_CHANGED: 'La persona cambió su destino mientras lo revisabas. Actualiza la página y revisa el destino nuevo.',
  WITHDRAWAL_KYC_REQUIRED: 'La persona no tiene KYC verificado.',
  WITHDRAWAL_NOT_REQUESTED: 'La solicitud ya no está pendiente de revisión.',
  WITHDRAWAL_NOT_APPROVED: 'La solicitud no está aprobada.',
  WITHDRAWAL_SEPARATE_PAYER_REQUIRED: 'Quien aprobó el retiro no puede confirmar su pago (se exige otro operador).',
  HOLD_REFERENCE_REUSED: 'Esa referencia bancaria ya se usó en otro pago.',
  WITHDRAWAL_REPLAY_CONFLICT: 'Esa solicitud ya se pagó con otra referencia.',
  MFA_REQUIRED: 'Se requiere verificación en dos pasos (MFA).',
  INVALID_REQUEST: 'Revisa los valores ingresados.',
  WITHDRAWAL_FAILED: 'No se pudo completar la acción.',
};

const cop = (cents: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(cents / 100);
const fmt = (value: string | null) => (value ? new Date(value).toLocaleString('es-CO') : '—');
const STATUS_ES: Record<string, string> = { REQUESTED: 'Por revisar', APPROVED: 'Aprobado, por pagar', PAID: 'Pagado', REJECTED: 'Rechazado', CANCELLED: 'Cancelado', EXPIRED: 'Vencido', FAILED: 'Pago fallido' };

export default function WalletWithdrawalsPage() {
  const [data, setData] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [paidAt, setPaidAt] = useState('');
  const [separatePayer, setSeparatePayer] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/wallet/withdrawals', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo leer el estado.');
      setData(body as State);
      setSeparatePayer((body as State).gate.requireSeparatePayer);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el estado.');
    }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const trimmed = reason.trim();
  const reasonValid = trimmed.length >= REASON_MIN;

  const send = async (payload: Record<string, unknown>, ok: string, clear: { reason?: boolean; payment?: boolean } = {}) => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const res = await fetch('/api/admin/wallet/withdrawals', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? ERRORS.WITHDRAWAL_FAILED);
      setMessage(ok);
      if (clear.reason) setReason('');
      if (clear.payment) { setReference(''); setPaidAt(''); }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : ERRORS.WITHDRAWAL_FAILED);
    }
    setBusy(false);
  };

  const toggleGate = () => {
    if (!data) return;
    const next = !data.gate.enabled;
    if (!window.confirm(next
      ? '¿Encender los retiros del Saldo CTG?\n\nLos usuarios podrán solicitar retiros de su saldo disponible (con KYC, destino verificado y límites). Queda en auditoría.'
      : '¿Apagar los retiros del Saldo CTG?\n\nNo se aceptarán solicitudes nuevas. Las ya creadas se pueden seguir revisando. Queda en auditoría.')) return;
    void send({ action: 'set_gate', enabled: next, requireSeparatePayer: separatePayer, reason: trimmed }, next ? 'Retiros del wallet ENCENDIDOS.' : 'Retiros del wallet APAGADOS.', { reason: true });
  };

  const saveSeparatePayer = () => void send({ action: 'set_gate', enabled: data?.gate.enabled ?? false, requireSeparatePayer: separatePayer, reason: trimmed }, 'Regla de pagador distinto guardada.', { reason: true });

  const approve = (row: OpenRow) => {
    if (!window.confirm(`¿Aprobar el retiro de ${cop(row.amountCents)} de ${row.person ?? 'esta persona'} a ${row.destinationMasked}?\n\nNo mueve dinero: solo habilita el pago.`)) return;
    void send({ action: 'approve', requestId: row.id }, 'Retiro aprobado. Realiza la transferencia y luego confirma el pago con la referencia bancaria.');
  };
  const reject = (row: OpenRow) => {
    if (!window.confirm(`¿Rechazar el retiro de ${cop(row.amountCents)} de ${row.person ?? 'esta persona'}? El saldo reservado vuelve a estar disponible.`)) return;
    void send({ action: 'reject', requestId: row.id, reason: trimmed }, 'Retiro rechazado. El saldo se liberó.', { reason: true });
  };
  const confirmPayment = (row: OpenRow) => {
    const iso = paidAt ? new Date(paidAt).toISOString() : '';
    if (!window.confirm(`¿Confirmar que ya pagaste ${cop(row.amountCents)} a ${row.destinationMasked} con la referencia "${reference.trim()}"?\n\nAquí se descuenta el saldo del usuario. No se puede deshacer.`)) return;
    void send({ action: 'confirm', requestId: row.id, reference: reference.trim(), paidAt: iso }, 'Pago confirmado. El saldo del usuario fue debitado.', { payment: true });
  };
  const failPayment = (row: OpenRow) => {
    if (!window.confirm(`¿Marcar como fallido el pago de ${cop(row.amountCents)} de ${row.person ?? 'esta persona'}? El saldo reservado vuelve a estar disponible.`)) return;
    void send({ action: 'fail', requestId: row.id, reason: trimmed }, 'Pago marcado como fallido. El saldo se liberó.', { reason: true });
  };
  const verify = (row: DestinationRow) => {
    if (!window.confirm(`¿Confirmas que el destino ${row.masked} pertenece a ${row.person ?? 'esta persona'} (verificado con la certificación bancaria u otra prueba)?`)) return;
    void send({ action: 'verify_destination', userId: row.userId, expectedFingerprint: row.fingerprint, reason: trimmed }, 'Destino verificado.', { reason: true });
  };

  const paymentReady = reference.trim().length > 0 && paidAt !== '';
  const isSuper = data?.role === 'SUPER_ADMIN';
  const g = data?.gate;

  return (
    <div className="space-y-6">
      <header className="rounded-[28px] border border-white/10 p-6 sm:p-8 bg-white/[.02]">
        <p className="text-[9px] uppercase tracking-[.28em] text-accent mb-3">CTG One · Finanzas</p>
        <h1 className="text-3xl sm:text-5xl font-outfit font-semibold">Retiros del Saldo CTG</h1>
        <p className="text-sm text-text-muted mt-3 max-w-3xl leading-relaxed">
          Cola de retiros de depósitos del wallet. El saldo se reserva al solicitar y solo se descuenta cuando confirmas el pago con la referencia bancaria.
          Rechazar, fallar, cancelar o vencer libera el saldo reservado.
        </p>
      </header>

      {(message || error) && (
        <div role="status" className="rounded-xl border px-4 py-3 text-sm"
          style={{ borderColor: error ? 'rgba(239,68,68,.3)' : 'rgba(34,197,94,.25)', background: error ? 'rgba(239,68,68,.06)' : 'rgba(34,197,94,.05)', color: error ? '#fca5a5' : '#86efac' }}>
          {error ?? message}
        </div>
      )}

      <section className="rounded-2xl border border-white/10 bg-white/[.02] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {g?.enabled && g.policyEnforced && g.holdGateEnabled ? <ShieldCheck className="text-accent" size={20} /> : <ShieldAlert className="text-amber-400" size={20} />}
            <div>
              <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">Estado de los retiros del wallet</p>
              <h2 className="text-xl font-outfit font-semibold">{loading || !g ? 'Cargando…' : g.enabled && g.policyEnforced && g.holdGateEnabled ? 'ABIERTOS' : 'CERRADOS'}</h2>
            </div>
          </div>
          <Button onClick={() => void load()} variant="secondary" size="sm"><RefreshCw size={14} /> Actualizar</Button>
        </div>
        {g && (
          <ul className="grid sm:grid-cols-3 gap-3 text-xs">
            <li className="rounded-xl border border-white/10 p-3"><span className="text-text-dim uppercase tracking-[.12em] text-[9px]">1 · Interruptor del wallet</span><p className="mt-1 text-white">{g.enabled ? 'Encendido' : 'Apagado'}</p></li>
            <li className="rounded-xl border border-white/10 p-3"><span className="text-text-dim uppercase tracking-[.12em] text-[9px]">2 · Política de retiros</span><p className="mt-1 text-white">{g.policyEnforced ? 'Encendida' : 'Apagada'}</p><Link className="text-accent underline" href="/admin/finance/withdrawal-policy">Abrir política</Link></li>
            <li className="rounded-xl border border-white/10 p-3"><span className="text-text-dim uppercase tracking-[.12em] text-[9px]">3 · Reservas de fondos</span><p className="mt-1 text-white">{g.holdGateEnabled ? 'Encendidas' : 'Apagadas'}</p><span className="text-text-dim">Se enciende aparte; afecta a todos los usos de reservas.</span></li>
          </ul>
        )}
        {g && <p className="text-[10px] text-text-dim">Último cambio del interruptor: {fmt(g.changedAt)} · {g.reason ?? 'estado inicial'}</p>}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[.02] p-5 space-y-4">
        <div>
          <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">MOTIVO</p>
          <h2 className="text-xl font-outfit font-semibold">Motivo de la acción</h2>
          <p className="text-xs text-text-muted mt-1">Obligatorio (mínimo {REASON_MIN} caracteres) para rechazar, marcar un pago como fallido, verificar un destino o cambiar el interruptor.</p>
        </div>
        <textarea aria-label="Motivo" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={2}
          className="w-full rounded-xl px-3 py-2 bg-black/30 border border-white/10 text-white text-sm" />
        <span className="text-[10px] text-text-dim">{trimmed.length}/{REASON_MIN} mín.</span>
        {isSuper && g && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[.07] pt-4">
            <label className="flex items-center gap-2 text-xs text-text-muted">
              <input type="checkbox" checked={separatePayer} onChange={e => setSeparatePayer(e.target.checked)} />
              Exigir que quien confirma el pago sea distinto de quien aprobó (dos operadores)
            </label>
            <div className="flex gap-2">
              <Button onClick={saveSeparatePayer} disabled={busy || !reasonValid || separatePayer === g.requireSeparatePayer} size="sm" variant="secondary">Guardar regla</Button>
              <Button onClick={toggleGate} disabled={busy || !reasonValid} size="sm">{g.enabled ? 'Apagar retiros del wallet' : 'Encender retiros del wallet'}</Button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[.02] overflow-hidden">
        <div className="p-5 border-b border-white/[.07] space-y-3">
          <div>
            <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">COLA</p>
            <h2 className="text-xl font-outfit font-semibold mt-1">Retiros por revisar y por pagar</h2>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-xs text-text-muted">Referencia bancaria del pago (para confirmar)
              <input value={reference} onChange={e => setReference(e.target.value)} maxLength={128} placeholder="Ej. numero de transaccion del banco"
                className="mt-1 w-full rounded-xl px-3 py-2 bg-black/30 border border-white/10 text-white text-sm" />
            </label>
            <label className="block text-xs text-text-muted">Fecha y hora del pago
              <input type="datetime-local" value={paidAt} onChange={e => setPaidAt(e.target.value)}
                className="mt-1 w-full rounded-xl px-3 py-2 bg-black/30 border border-white/10 text-white text-sm" />
            </label>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[9px] uppercase tracking-[.12em] text-text-dim">
              <tr><th className="p-4">Persona</th><th className="p-4">Monto</th><th className="p-4">Destino</th><th className="p-4">Estado</th><th className="p-4">Solicitado / vence</th><th className="p-4"><span className="sr-only">Acciones</span></th></tr>
            </thead>
            <tbody>
              {(data?.open ?? []).map(row => (
                <tr key={row.id} className="border-t border-white/[.06] align-top">
                  <td className="p-4">{row.person ?? row.userId}<p className="text-[10px] text-text-dim">KYC: {row.kyc ?? '—'}</p></td>
                  <td className="p-4 whitespace-nowrap">{cop(row.amountCents)}</td>
                  <td className="p-4">{row.destinationMasked}</td>
                  <td className="p-4">{STATUS_ES[row.status]}{row.reviewedBy && <p className="text-[10px] text-text-dim">por {row.reviewedByMe ? 'ti' : row.reviewedBy}</p>}</td>
                  <td className="p-4 whitespace-nowrap">{fmt(row.createdAt)}<p className="text-[10px] text-text-dim">vence {fmt(row.expiresAt)}</p></td>
                  <td className="p-4 text-right space-y-2">
                    {row.status === 'REQUESTED' && (
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button size="sm" disabled={busy} onClick={() => approve(row)}>Aprobar</Button>
                        <Button size="sm" variant="secondary" disabled={busy || !reasonValid} onClick={() => reject(row)}>Rechazar</Button>
                      </div>
                    )}
                    {row.status === 'APPROVED' && (
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button size="sm" disabled={busy || !paymentReady} onClick={() => confirmPayment(row)}>Confirmar pago</Button>
                        <Button size="sm" variant="secondary" disabled={busy || !reasonValid} onClick={() => failPayment(row)}>Pago fallido</Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {!(data?.open ?? []).length && <tr><td colSpan={6} className="p-6 text-text-dim">No hay retiros por revisar ni por pagar.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[.02] overflow-hidden">
        <div className="p-5 border-b border-white/[.07]">
          <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">DESTINOS</p>
          <h2 className="text-xl font-outfit font-semibold mt-1">Pendientes de verificar</h2>
          <p className="text-xs text-text-muted mt-1">Verifica solo después de comprobar que la cuenta o llave es del mismo titular. Usa el motivo para anotar la prueba. Un destino nuevo o cambiado vuelve a esta lista.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[9px] uppercase tracking-[.12em] text-text-dim">
              <tr><th className="p-4">Persona</th><th className="p-4">KYC</th><th className="p-4">Destino</th><th className="p-4">Registrado</th><th className="p-4"><span className="sr-only">Acciones</span></th></tr>
            </thead>
            <tbody>
              {(data?.destinations ?? []).map(row => (
                <tr key={row.userId} className="border-t border-white/[.06]">
                  <td className="p-4">{row.person ?? row.userId}</td>
                  <td className="p-4">{row.kyc ?? '—'}</td>
                  <td className="p-4">{row.masked}</td>
                  <td className="p-4 whitespace-nowrap">{fmt(row.changedAt)}</td>
                  <td className="p-4 text-right"><Button size="sm" variant="secondary" disabled={busy || !reasonValid} onClick={() => verify(row)}><BadgeCheck size={14} /> Verificar</Button></td>
                </tr>
              ))}
              {!(data?.destinations ?? []).length && <tr><td colSpan={5} className="p-6 text-text-dim">No hay destinos pendientes.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[.02] overflow-hidden">
        <div className="p-5 border-b border-white/[.07]">
          <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">HISTORIAL</p>
          <h2 className="text-xl font-outfit font-semibold mt-1">Retiros recientes</h2>
          {data?.reconciliation && (
            <p className="text-[10px] text-text-dim mt-2">
              Conciliación — pagados sin reserva capturada: {data.reconciliation.paid_without_captured_hold} · reservas capturadas sin pago: {data.reconciliation.captured_hold_not_paid} ·
              reservas liberadas con solicitud abierta: {data.reconciliation.released_hold_still_open} · vencidas sin liberar: {data.reconciliation.requested_past_deadline} · aprobadas hace más de 3 días: {data.reconciliation.approved_older_than_3_days}
            </p>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[9px] uppercase tracking-[.12em] text-text-dim">
              <tr><th className="p-4">Persona</th><th className="p-4">Monto</th><th className="p-4">Estado</th><th className="p-4">Referencia</th><th className="p-4">Fecha</th></tr>
            </thead>
            <tbody>
              {(data?.recent ?? []).map(row => (
                <tr key={row.id} className="border-t border-white/[.06]">
                  <td className="p-4">{row.person ?? '—'}</td>
                  <td className="p-4 whitespace-nowrap">{cop(row.amountCents)}</td>
                  <td className="p-4">{STATUS_ES[row.status] ?? row.status}{row.note && <p className="text-[10px] text-text-dim">{row.note}</p>}</td>
                  <td className="p-4">{row.externalReference ?? '—'}</td>
                  <td className="p-4 whitespace-nowrap">{fmt(row.paidAt ?? row.createdAt)}</td>
                </tr>
              ))}
              {!(data?.recent ?? []).length && <tr><td colSpan={5} className="p-6 text-text-dim">Sin retiros cerrados todavía.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

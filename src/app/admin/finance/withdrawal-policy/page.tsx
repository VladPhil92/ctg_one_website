'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { BadgeCheck, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';

const REASON_MIN = 10;

type Policy = {
  enforced: boolean; requireVerifiedKyc: boolean; requireVerifiedDestination: boolean;
  minAmountCents: number | null; maxPerRequestCents: number | null; maxPer24hCents: number | null; maxPer30dCents: number | null;
  destinationCooldownHours: number | null; requestExpiryDays: number | null;
  reason: string | null; changedAt: string | null; changedBy: string | null;
};
type Awaiting = { userId: string; person: string | null; kycStatus: string; destinationMasked: string | null; fingerprint: string; changedAt: string | null };
type AuditRow = { id: string; action: string; actor: string | null; details: Record<string, unknown>; createdAt: string };

// Valores propuestos y confirmados por Pablo el 29-dic-2026 (se cargan solo al pulsar el botón; nada se enciende solo).
const PROPOSED = { min: '50000', perRequest: '5000000', per24h: '10000000', per30d: '30000000', cooldown: '48', expiry: '7' };

const ERRORS: Record<string, string> = {
  REASON_REQUIRED: `El motivo es obligatorio (mínimo ${REASON_MIN} caracteres).`,
  FORBIDDEN: 'Solo SUPER_ADMIN puede cambiar la política.',
  UNAUTHORIZED: 'Sesión expirada. Inicia sesión de nuevo.',
  FIGURES_REQUIRED: 'No se puede encender: faltan cifras. Define todas antes de encender.',
  CAPS_ORDER: 'Los topes deben ir en orden: mínimo ≤ por solicitud ≤ 24 horas ≤ 30 días.',
  OWN_DESTINATION: 'No puedes verificar tu propio destino.',
  NO_DESTINATION: 'Esa persona no tiene destino registrado.',
  DESTINATION_CHANGED: 'La persona cambió su destino mientras lo revisabas. Actualiza la página y revisa el destino nuevo.',
  INVALID_REQUEST: 'Revisa los valores ingresados.',
};

const cop = (cents: number | null) => (cents === null ? '—' : new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(cents / 100));
const fmt = (value: string | null) => (value ? new Date(value).toLocaleString('es-CO') : '—');
const toCents = (pesos: string) => Math.round(Number(pesos.replace(/[^\d.]/g, '')) * 100);

export default function WithdrawalPolicyPage() {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [awaiting, setAwaiting] = useState<Awaiting[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [form, setForm] = useState({ min: '', perRequest: '', per24h: '', per30d: '', cooldown: '', expiry: '' });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/withdrawal-policy', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo leer la política.');
      setPolicy(body.policy);
      setAwaiting(body.awaitingDestinations ?? []);
      setAudit(body.audit ?? []);
      const p: Policy = body.policy;
      setForm({
        min: p.minAmountCents === null ? '' : String(p.minAmountCents / 100),
        perRequest: p.maxPerRequestCents === null ? '' : String(p.maxPerRequestCents / 100),
        per24h: p.maxPer24hCents === null ? '' : String(p.maxPer24hCents / 100),
        per30d: p.maxPer30dCents === null ? '' : String(p.maxPer30dCents / 100),
        cooldown: p.destinationCooldownHours === null ? '' : String(p.destinationCooldownHours),
        expiry: p.requestExpiryDays === null ? '' : String(p.requestExpiryDays),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la política.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const trimmed = reason.trim();
  const reasonValid = trimmed.length >= REASON_MIN;
  const figuresComplete = Object.values(form).every(v => v.trim() !== '');

  const send = async (payload: Record<string, unknown>, ok: string) => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const res = await fetch('/api/admin/withdrawal-policy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, reason: trimmed }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo completar la acción.');
      setMessage(ok); setReason('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
    }
    setBusy(false);
  };

  const saveFigures = () => send({
    action: 'set_policy',
    minAmountCents: toCents(form.min), maxPerRequestCents: toCents(form.perRequest),
    maxPer24hCents: toCents(form.per24h), maxPer30dCents: toCents(form.per30d),
    destinationCooldownHours: Number(form.cooldown), requestExpiryDays: Number(form.expiry),
  }, 'Cifras guardadas. La política no cambia de estado hasta que la enciendas.');

  const toggleEnforced = () => {
    if (!policy) return;
    const next = !policy.enforced;
    const ok = window.confirm(next
      ? 'Encender la política de retiros?\n\nLos nuevos retiros exigirán KYC verificado, destino verificado, espera tras cambiar destino y los límites. Queda en auditoría.'
      : 'Apagar la política de retiros?\n\nLos nuevos retiros volverán a validarse solo por saldo y destino registrado. Queda en auditoría.');
    if (!ok) return;
    void send({ action: 'set_policy', enforced: next }, next ? 'Política ENCENDIDA.' : 'Política APAGADA.');
  };

  const verify = (row: Awaiting) => {
    if (!window.confirm(`Confirmas que el destino ${row.destinationMasked ?? ''} pertenece a ${row.person ?? 'esta persona'} (verificado con la certificación bancaria u otra prueba)?`)) return;
    void send({ action: 'verify_destination', userId: row.userId, expectedFingerprint: row.fingerprint }, 'Destino verificado.');
  };

  const input = (key: keyof typeof form, label: string, hint: string) => (
    <label className="block text-xs text-text-muted">{label}
      <input inputMode="numeric" value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })}
        className="mt-1 w-full rounded-xl px-3 py-2 bg-black/30 border border-white/10 text-white text-sm" />
      <span className="text-[10px] text-text-dim">{hint}</span>
    </label>
  );

  return (
    <div className="space-y-6">
      <header className="rounded-[28px] border border-white/10 p-6 sm:p-8 bg-white/[.02]">
        <p className="text-[9px] uppercase tracking-[.28em] text-accent mb-3">CTG One · Finanzas</p>
        <h1 className="text-3xl sm:text-5xl font-outfit font-semibold">Política de retiros</h1>
        <p className="text-sm text-text-muted mt-3 max-w-3xl leading-relaxed">
          Controles del retiro de inversión: KYC verificado, destino verificado del mismo titular, espera tras cambiar el destino, límites y caducidad.
          Apagada, el retiro funciona como antes. No se puede encender sin todas las cifras.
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
            {policy?.enforced ? <ShieldCheck className="text-accent" size={20} /> : <ShieldAlert className="text-amber-400" size={20} />}
            <div>
              <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">Estado actual</p>
              <h2 className="text-xl font-outfit font-semibold">{loading || !policy ? 'Cargando…' : policy.enforced ? 'ENCENDIDA' : 'APAGADA'}</h2>
            </div>
          </div>
          <Button onClick={() => void load()} variant="secondary" size="sm"><RefreshCw size={14} /> Actualizar</Button>
        </div>
        {policy && (
          <dl className="grid sm:grid-cols-3 gap-3 text-xs">
            <div><dt className="text-text-dim uppercase tracking-[.12em] text-[9px]">Mínimo</dt><dd className="mt-1 text-white">{cop(policy.minAmountCents)}</dd></div>
            <div><dt className="text-text-dim uppercase tracking-[.12em] text-[9px]">Por solicitud</dt><dd className="mt-1 text-white">{cop(policy.maxPerRequestCents)}</dd></div>
            <div><dt className="text-text-dim uppercase tracking-[.12em] text-[9px]">Por 24 horas</dt><dd className="mt-1 text-white">{cop(policy.maxPer24hCents)}</dd></div>
            <div><dt className="text-text-dim uppercase tracking-[.12em] text-[9px]">Por 30 días</dt><dd className="mt-1 text-white">{cop(policy.maxPer30dCents)}</dd></div>
            <div><dt className="text-text-dim uppercase tracking-[.12em] text-[9px]">Espera tras cambio de destino</dt><dd className="mt-1 text-white">{policy.destinationCooldownHours === null ? '—' : `${policy.destinationCooldownHours} h`}</dd></div>
            <div><dt className="text-text-dim uppercase tracking-[.12em] text-[9px]">Caducidad de solicitudes</dt><dd className="mt-1 text-white">{policy.requestExpiryDays === null ? '—' : `${policy.requestExpiryDays} días`}</dd></div>
          </dl>
        )}
        {policy && <p className="text-[10px] text-text-dim">Último cambio: {policy.changedBy ?? 'estado inicial'} · {fmt(policy.changedAt)} · {policy.reason ?? '—'}</p>}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[.02] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">CIFRAS</p>
            <h2 className="text-xl font-outfit font-semibold">Límites y plazos</h2>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setForm(PROPOSED)}>Cargar valores propuestos</Button>
        </div>
        <div className="grid sm:grid-cols-3 gap-4">
          {input('min', 'Mínimo por retiro (COP)', 'Pesos')}
          {input('perRequest', 'Máximo por solicitud (COP)', 'Pesos')}
          {input('per24h', 'Máximo por 24 horas (COP)', 'Pesos')}
          {input('per30d', 'Máximo por 30 días (COP)', 'Pesos')}
          {input('cooldown', 'Espera tras cambiar destino (horas)', '0 = sin espera')}
          {input('expiry', 'Caducidad de solicitudes (días)', 'Libera el saldo reservado')}
        </div>
        <label htmlFor="wp-reason" className="block text-[9px] uppercase tracking-[.18em] text-text-dim">
          Motivo del cambio (obligatorio, mínimo {REASON_MIN} caracteres)
        </label>
        <textarea id="wp-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={2}
          className="w-full rounded-xl px-3 py-2 bg-black/30 border border-white/10 text-white text-sm" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[10px] text-text-dim">{trimmed.length}/{REASON_MIN} mín.</span>
          <div className="flex gap-2">
            <Button onClick={() => void saveFigures()} disabled={busy || !reasonValid || !figuresComplete} size="sm" variant="secondary">Guardar cifras</Button>
            <Button onClick={toggleEnforced} disabled={busy || !reasonValid || !policy || (!policy.enforced && !figuresComplete)} size="sm">
              {policy?.enforced ? 'Apagar política' : 'Encender política'}
            </Button>
          </div>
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
              <tr><th className="p-4">Persona</th><th className="p-4">KYC</th><th className="p-4">Destino</th><th className="p-4">Registrado</th><th className="p-4" /></tr>
            </thead>
            <tbody>
              {awaiting.map(row => (
                <tr key={row.userId} className="border-t border-white/[.06]">
                  <td className="p-4">{row.person ?? row.userId}</td>
                  <td className="p-4">{row.kycStatus}</td>
                  <td className="p-4">{row.destinationMasked ?? '—'}</td>
                  <td className="p-4 whitespace-nowrap">{fmt(row.changedAt)}</td>
                  <td className="p-4 text-right">
                    <Button size="sm" variant="secondary" disabled={busy || !reasonValid} onClick={() => verify(row)}><BadgeCheck size={14} /> Verificar</Button>
                  </td>
                </tr>
              ))}
              {!awaiting.length && <tr><td colSpan={5} className="p-6 text-text-dim">No hay destinos pendientes.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[.02] overflow-hidden">
        <div className="p-5 border-b border-white/[.07]">
          <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">AUDITORÍA</p>
          <h2 className="text-xl font-outfit font-semibold mt-1">Cambios recientes</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[9px] uppercase tracking-[.12em] text-text-dim">
              <tr><th className="p-4">Fecha</th><th className="p-4">Acción</th><th className="p-4">Actor</th></tr>
            </thead>
            <tbody>
              {audit.map(row => (
                <tr key={row.id} className="border-t border-white/[.06]">
                  <td className="p-4 whitespace-nowrap">{fmt(row.createdAt)}</td>
                  <td className="p-4">{row.action}</td>
                  <td className="p-4">{row.actor ?? 'Sistema'}</td>
                </tr>
              ))}
              {!audit.length && <tr><td colSpan={3} className="p-6 text-text-dim">Sin registros.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

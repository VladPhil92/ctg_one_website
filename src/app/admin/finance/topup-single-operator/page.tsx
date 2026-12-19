'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';

const REASON_MIN = 10;
type Mode = { enabled: boolean; reason: string | null; changedAt: string | null; changedBy: string | null };
type AuditRow = { id: string; action: string; actor: string | null; details: Record<string, unknown>; createdAt: string };

const ERRORS: Record<string, string> = {
  REASON_REQUIRED: `El motivo es obligatorio (mínimo ${REASON_MIN} caracteres).`,
  FORBIDDEN: 'Solo SUPER_ADMIN puede cambiar este modo.',
  UNAUTHORIZED: 'Sesión expirada. Inicia sesión de nuevo.',
};

function fmt(value: string | null) {
  return value ? new Date(value).toLocaleString('es-CO') : '—';
}

export default function TopupSingleOperatorPage() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/wallet/topup-single-operator', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo leer el estado del modo.');
      setMode(body.mode);
      setAudit(body.audit ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el estado del modo.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const trimmed = reason.trim();
  const reasonValid = trimmed.length >= REASON_MIN;

  const toggle = async () => {
    if (!mode || !reasonValid) return;
    const next = !mode.enabled;
    const ok = window.confirm(next
      ? 'Activar el modo de operador único?\n\nPermitirá que un SUPER_ADMIN concilie recargas que él mismo verificó. Queda registrado en auditoría.'
      : 'Desactivar el modo de operador único?\n\nVolverá a exigirse un conciliador distinto del verificador.');
    if (!ok) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/wallet/topup-single-operator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next, reason: trimmed }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo actualizar el modo.');
      setMessage(next ? 'Modo de operador único ACTIVADO.' : 'Modo de operador único DESACTIVADO.');
      setReason('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo actualizar el modo.');
    }
    setBusy(false);
  };

  return (
    <div className="space-y-6">
      <header className="rounded-[28px] border border-white/10 p-6 sm:p-8 bg-white/[.02]">
        <p className="text-[9px] uppercase tracking-[.28em] text-accent mb-3">CTG One · Wallet</p>
        <h1 className="text-3xl sm:text-5xl font-outfit font-semibold">Modo operador único</h1>
        <p className="text-sm text-text-muted mt-3 max-w-3xl leading-relaxed">
          Conciliación de recargas por QR. Por defecto el verificador y el conciliador deben ser personas distintas. Con este modo activo,
          un SUPER_ADMIN puede conciliar una recarga que él mismo verificó; la recarga queda marcada como auto-conciliada y se registra en auditoría.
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
            {mode?.enabled ? <ShieldAlert className="text-amber-400" size={20} /> : <ShieldCheck className="text-accent" size={20} />}
            <div>
              <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">Estado actual</p>
              <h2 className="text-xl font-outfit font-semibold">{loading || !mode ? 'Cargando…' : mode.enabled ? 'ACTIVO' : 'INACTIVO'}</h2>
            </div>
          </div>
          <Button onClick={() => void load()} variant="secondary" size="sm"><RefreshCw size={14} /> Actualizar</Button>
        </div>
        {mode && (
          <dl className="grid sm:grid-cols-3 gap-3 text-xs">
            <div><dt className="text-text-dim uppercase tracking-[.12em] text-[9px]">Cambiado por</dt><dd className="mt-1 text-white">{mode.changedBy ?? 'Estado inicial'}</dd></div>
            <div><dt className="text-text-dim uppercase tracking-[.12em] text-[9px]">Fecha</dt><dd className="mt-1 text-white">{fmt(mode.changedAt)}</dd></div>
            <div><dt className="text-text-dim uppercase tracking-[.12em] text-[9px]">Motivo</dt><dd className="mt-1 text-white">{mode.reason ?? '—'}</dd></div>
          </dl>
        )}
      </section>

      {mode && (
        <section className="rounded-2xl border border-white/10 bg-white/[.02] p-5 space-y-3">
          <label htmlFor="so-reason" className="text-[9px] uppercase tracking-[.18em] text-text-dim">
            Motivo del cambio (obligatorio, mínimo {REASON_MIN} caracteres)
          </label>
          <textarea id="so-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={3}
            className="w-full rounded-xl px-3 py-2 bg-black/30 border border-white/10 text-white text-sm" />
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-text-dim">{trimmed.length}/{REASON_MIN} mín.</span>
            <Button onClick={() => void toggle()} disabled={busy || !reasonValid} size="sm">
              {mode.enabled ? 'Desactivar modo' : 'Activar modo'}
            </Button>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-white/10 bg-white/[.02] overflow-hidden">
        <div className="p-5 border-b border-white/[.07]">
          <p className="text-[9px] uppercase tracking-[.18em] text-text-dim">AUDITORÍA</p>
          <h2 className="text-xl font-outfit font-semibold mt-1">Cambios de modo y conciliaciones</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[9px] uppercase tracking-[.12em] text-text-dim">
              <tr><th className="p-4">Fecha</th><th className="p-4">Acción</th><th className="p-4">Actor</th><th className="p-4">Detalle</th></tr>
            </thead>
            <tbody>
              {audit.map(row => {
                const d = row.details;
                const detail = row.action === 'set_wallet_topup_single_operator_mode'
                  ? `${d.enabled ? 'Activado' : 'Desactivado'} · ${String(d.reason ?? '')}`
                  : `Recarga conciliada${d.auto_reconciled ? ' (auto-conciliada)' : ''} · ${String(d.amount_cents ?? '')} centavos`;
                return (
                  <tr key={row.id} className="border-t border-white/[.06]">
                    <td className="p-4 whitespace-nowrap">{fmt(row.createdAt)}</td>
                    <td className="p-4">{row.action === 'set_wallet_topup_single_operator_mode' ? 'Cambio de modo' : 'Conciliación'}</td>
                    <td className="p-4">{row.actor ?? '—'}</td>
                    <td className="p-4 text-text-muted">{detail}</td>
                  </tr>
                );
              })}
              {!audit.length && <tr><td colSpan={4} className="p-6 text-text-dim">Sin registros.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

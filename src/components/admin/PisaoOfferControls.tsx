'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { certificationHealth } from '@/lib/investment/pisao-compliance';
import { bogotaToday } from '@/lib/investment/pisao-overdue';

type Cert = { seq: number; smmlv_cop: number; valid_from: string; valid_to: string; resolution: string; ceiling_up_to_6_bp: number; ceiling_up_to_25_bp: number; ceiling_up_to_120_bp: number };
type Data = {
  invitations: { userId: string; email: string | null }[]; certifications: Cert[];
  usage: { obligations: number; maxObligations: number; lenders: number; maxLenders: number };
};
const ERRORS: Record<string, string> = {
  REASON_REQUIRED: 'Escribe el motivo (mínimo 10 caracteres).', NOT_FOUND: 'No hay un usuario con ese correo o no estaba invitado.',
  INVALID_REQUEST: 'Revisa las fechas, el salario mínimo y los porcentajes.', FORBIDDEN: 'Solo SUPER_ADMIN.',
};
const FIELDS = [
  ['validFrom', 'Vigente desde (AAAA-MM-DD)'], ['validTo', 'Vigente hasta (AAAA-MM-DD)'], ['resolution', 'Resolución de la Superfinanciera'],
  ['smmlv', 'Salario mínimo mensual (COP, solo números)'], ['upTo6', 'Usura % E.A. · hasta 6 salarios'],
  ['upTo25', 'Usura % E.A. · de 6 a 25 salarios'], ['upTo120', 'Usura % E.A. · de 25 a 120 salarios'],
] as const;
const input = 'mt-1 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 py-2 text-sm';
const button = 'min-h-11 rounded-xl border border-[#e3b653]/50 px-4 text-sm font-semibold text-[#e3b653] disabled:opacity-50';
const pct = (bp: number) => `${Math.trunc(bp / 100)},${String(bp % 100).padStart(2, '0')} %`;

export function PisaoOfferControls() {
  const [data, setData] = useState<Data | null>(null);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [form, setForm] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/pisao-loans/controls', { cache: 'no-store' }).catch(() => null);
    if (res?.ok) setData(await res.json());
    else setMessage('No se pudieron leer los controles.');
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function send(payload: Record<string, unknown>, confirmText: string) {
    if (!window.confirm(`${confirmText}\n\nQueda registrado en auditoría.`)) return;
    setBusy(true); setMessage(null);
    const res = await fetch('/api/admin/pisao-loans/controls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, reason }) }).catch(() => null);
    const body = await res?.json().catch(() => ({}));
    if (!res?.ok) setMessage(ERRORS[body?.error] ?? 'No se pudo completar la acción.');
    else { setMessage('Guardado.'); await load(); }
    setBusy(false);
  }

  const current = data?.certifications[0];
  const health = data ? certificationHealth(current ?? null, bogotaToday()) : null;
  const HEALTH_TEXT: Record<string, string> = {
    MISSING: 'Falta la certificación mensual de usura: no se admiten contratos nuevos.',
    EXPIRED: 'La última certificación ya no está vigente: registra la del mes. No se admiten contratos nuevos.',
    EXPIRING_SOON: 'La certificación vence en pocos días: registra la del próximo periodo.',
    BELOW_AGREED_RATE: 'Algún tope certificado quedó por debajo de 42,58 % E.A. (tasa a 12 meses): esos rangos de monto no admiten contratos a 12 meses; los de 24 y 36 meses solo se bloquean si bajan de 36,08 % y 31,38 % E.A.',
  };
  return <section className="mt-5 rounded-2xl border border-white/10 bg-[#101315] p-4" aria-label="Oferta cerrada y tope de tasa">
    <h2 className="font-outfit text-lg font-semibold">Oferta cerrada y tope de tasa</h2>
    {health && HEALTH_TEXT[health.health] && <p role="alert" className="mt-2 rounded-xl border border-amber-400/40 p-3 text-sm text-amber-200">{HEALTH_TEXT[health.health]}</p>}
    {data && <p className="mt-1 text-sm text-white/70">Acreedores: <strong>{data.usage.lenders} de {data.usage.maxLenders}</strong> · Obligaciones: <strong>{data.usage.obligations} de {data.usage.maxObligations}</strong></p>}
    <p className="mt-1 text-xs text-white/60">{current
      ? `Última certificación: ${current.resolution}, del ${current.valid_from} al ${current.valid_to}. Topes: ${pct(current.ceiling_up_to_6_bp)} · ${pct(current.ceiling_up_to_25_bp)} · ${pct(current.ceiling_up_to_120_bp)}.`
      : 'No hay certificación registrada: no se admiten contratos nuevos.'} Tasas pactadas: 3 % mensual a 12 meses (42,58 % E.A.), 2,6 % a 24 meses (36,08 % E.A.) y 2,3 % a 36 meses (31,38 % E.A.).</p>
    <label className="mt-3 block text-xs text-white/60">Motivo (mínimo 10 caracteres)
      <input value={reason} onChange={e => setReason(e.target.value)} className={input} /></label>
    <label className="mt-3 block text-xs text-white/60">Correo del inversionista
      <input type="email" value={email} onChange={e => setEmail(e.target.value)} className={input} /></label>
    <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" disabled={busy || !email} onClick={() => void send({ action: 'invite', email }, `¿Invitar a ${email}?`)} className={button}>Invitar</button>
      <button type="button" disabled={busy || !email} onClick={() => void send({ action: 'revoke', email }, `¿Retirar la invitación de ${email}?`)} className={button}>Retirar invitación</button>
    </div>
    {data && data.invitations.length > 0 && <p className="mt-2 text-xs text-white/65">Invitados: {data.invitations.map(i => i.email ?? i.userId).join(', ')}</p>}
    <details className="mt-4">
      <summary className="cursor-pointer text-sm font-semibold text-[#e3b653]">Registrar certificación mensual de usura</summary>
      <p className="mt-2 text-xs text-white/60">Copia las cifras de la resolución oficial de la Superintendencia Financiera para crédito productivo urbano y de mayor monto.</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">{FIELDS.map(([key, label]) => <label key={key} className="text-xs text-white/60">{label}
        <input value={form[key] ?? ''} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} className={input} /></label>)}</div>
      <button type="button" disabled={busy || FIELDS.some(([key]) => !form[key]?.trim())} onClick={() => void send({ action: 'certify', ...form, smmlv: Number(form.smmlv) }, '¿Registrar esta certificación?')} className={`${button} mt-3`}>Registrar certificación</button>
    </details>
    {message && <p role="status" className="mt-3 text-sm text-amber-200">{message}</p>}
  </section>;
}

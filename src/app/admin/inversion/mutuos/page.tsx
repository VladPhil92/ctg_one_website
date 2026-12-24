'use client';

import { bogotaToday, daysBetween, isInstallmentOverdue } from '@/lib/investment/pisao-overdue';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AdminPageHeader, EmptyState, StatusChip, type Tone } from '@/components/admin/AdminPageUi';
import { PisaoOfferControls } from '@/components/admin/PisaoOfferControls';
import { PisaoUsuryReview } from '@/components/admin/PisaoUsuryReview';
import { PISAO_LOAN_STATUS_LABEL, isPisaoLoanStatus, type PisaoLoanStatus } from '@/lib/investment/pisao-loans';
import { formatCOP, groupCopDigits, parseAmountDigits } from '@/lib/investment/interest-format';

type Loan = {
  id: string; amount_cop: number; term_months: number; status: string; payment_reference: string; accepted_at: string; expires_at: string;
  proof_submitted_at: string | null; proof_original_name: string | null; confirmed_at: string | null; review_note: string | null;
  contract_version: string; contract_sha256: string; person: { name: string | null; email: string | null };
};
type Installment = { loan_id: string; month_no: number; due_date: string; interest_cop: number; principal_cop: number; status: string; paid_at: string | null };
type Settings = { enabled: boolean; approved_contract_version: string | null; reason: string | null } | null;
const ERRORS: Record<string, string> = {
  AMOUNT_MISMATCH: 'El monto que digitaste no coincide con el solicitado. No se activó nada.', NOTE_REQUIRED: 'La nota es obligatoria (mínimo 5 caracteres).',
  STATE_INVALID: 'La solicitud ya no está en un estado válido para esa acción.', OUT_OF_ORDER: 'Marca primero las cuotas anteriores.', REASON_REQUIRED: 'Escribe el motivo (mínimo 10 caracteres).',
  CONTRACT_INCOMPLETE: 'El contrato aún tiene campos legales sin completar; no se puede habilitar.', FORBIDDEN: 'Solo SUPER_ADMIN.', UNAUTHORIZED: 'Sesión expirada.', NOT_FOUND: 'No existe.',
  APPROVAL_REQUIRED: 'La doble aprobación está encendida: pide la aprobación en Aprobaciones, y pega aquí su ID.', APPROVAL_INVALID: 'La aprobación no sirve: ya se usó, venció, no está aprobada o no coincide con esta acción.',
  APPROVAL_GATE_UNAVAILABLE: 'No se pudo verificar la doble aprobación; por seguridad no se ejecutó nada.',
};
const fmt = (v: string) => new Date(v).toLocaleString('es-CO');

function loanTone(status: string): Tone {
  if (status === 'ACTIVE' || status === 'COMPLETED' || status === 'PAID') return 'success';
  if (status === 'PAYMENT_SUBMITTED') return 'review';
  if (status === 'AWAITING_PAYMENT') return 'pending';
  if (status.includes('REJECT') || status.includes('CANCEL') || status.includes('DEFAULT')) return 'danger';
  return 'neutral';
}

export default function PisaoLoansAdminPage() {
  const [loans, setLoans] = useState<Loan[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [settings, setSettings] = useState<Settings>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [received, setReceived] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [approvalId, setApprovalId] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/admin/pisao-loans', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo leer la cola.');
      setLoans(body.loans); setInstallments(body.installments); setSettings(body.settings); setPending(body.contract?.pendingFields ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo leer la cola.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function act(key: string, payload: Record<string, unknown>, confirmText: string) {
    if (!window.confirm(`${confirmText}\n\nQueda registrado en auditoría.`)) return;
    setBusy(key); setError(null);
    try {
      const res = await fetch('/api/admin/pisao-loans', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(approvalId.trim() ? { ...payload, approvalId: approvalId.trim() } : payload) });
      const body = await res.json();
      if (!res.ok) throw new Error(ERRORS[body.error] ?? 'No se pudo completar la acción.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la acción.'); }
    setBusy(null);
  }

  async function viewProof(id: string) {
    setError(null);
    const res = await fetch(`/api/admin/pisao-loans/${id}/proof`, { cache: 'no-store' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.url) { setError('No se pudo abrir el comprobante.'); return; }
    window.open(body.url, '_blank', 'noopener,noreferrer');
  }

  const toReview = loans.filter(l => l.status === 'PAYMENT_SUBMITTED').length;
  const activeCount = loans.filter(l => l.status === 'ACTIVE').length;
  return <div className="pb-8 text-white">
    <AdminPageHeader href="/admin/inversion/mutuos" title="Mutuos PISÁO"
      description="Valida el comprobante contra tu banco, digita el monto recibido y confirma. Solo con coincidencia exacta se activa el mutuo. No mueve Saldo CTG."
      stats={[
        { label: 'Comprobantes por validar', value: toReview, tone: toReview > 0 ? 'pending' : 'success' },
        { label: 'Activos', value: activeCount, tone: 'success' },
        { label: settings?.enabled ? 'Cobro habilitado' : 'Cobro apagado', value: settings?.enabled ? 'Sí' : 'No', tone: settings?.enabled ? 'success' : 'neutral' },
      ]} />
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#101315] p-4" aria-label="Doble aprobación">
      <label className="block text-xs text-white/60" htmlFor="pisao-approval">ID de aprobación (solo si la doble aprobación está encendida; se usa una vez)</label>
      <input id="pisao-approval" value={approvalId} onChange={e => setApprovalId(e.target.value)} className="mt-1 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 py-2 text-sm" />
    </section>
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#101315] p-4" aria-label="Habilitación">
      <p className="text-sm">Cobro de mutuos: <strong>{settings?.enabled ? 'HABILITADO' : 'APAGADO'}</strong>{settings?.approved_contract_version ? ` · contrato ${settings.approved_contract_version}` : ''}</p>
      {pending.length > 0 && <p className="mt-1 text-xs text-amber-200">Campos del contrato sin completar: {pending.join(', ')}. No se puede habilitar hasta completarlos y que el abogado apruebe el texto.</p>}
      <label className="mt-2 block text-xs text-white/60" htmlFor="pisao-reason">Motivo (mínimo 10 caracteres)</label>
      <input id="pisao-reason" value={reason} onChange={e => setReason(e.target.value)} className="mt-1 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 py-2 text-sm" />
      <button type="button" disabled={busy === 'settings'} onClick={() => void act('settings', { action: 'settings', enabled: !settings?.enabled, note: reason }, settings?.enabled ? 'Apagar el cobro de mutuos?' : 'Habilitar el cobro de mutuos con el texto de contrato actual?')}
        className="mt-3 min-h-11 rounded-xl border border-[#e3b653]/50 px-4 text-sm font-semibold text-[#e3b653] disabled:opacity-50">{settings?.enabled ? 'Apagar' : 'Habilitar'}</button>
    </section>
    <PisaoOfferControls />
    <PisaoUsuryReview />
    <button type="button" onClick={() => void load()} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]"><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
    {error && <p role="alert" className="mt-3 rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">{error}</p>}
    {loans.length === 0 && !error && <div className="mt-4"><EmptyState href="/admin/inversion/mutuos" title="No hay solicitudes abiertas" text="Los mutuos firmados con comprobante aparecerán aquí para validarlos." /></div>}
    <ul className="mt-4 space-y-4">
      {loans.map(l => {
        const status = isPisaoLoanStatus(l.status) ? l.status as PisaoLoanStatus : null;
        const rows = installments.filter(i => i.loan_id === l.id);
        const nextDue = rows.find(r => r.status !== 'PAID');
        return <li key={l.id} className="rounded-2xl border border-white/10 bg-[#101315] p-5" style={{ borderLeft: '3px solid #E0B84F' }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="font-outfit text-lg font-semibold">{formatCOP(Number(l.amount_cop))} · {l.term_months} meses</h2>
              <p className="text-sm text-white/70">{l.person.name ?? 'Sin nombre'} · {l.person.email ?? 'sin correo'}</p>
              <p className="text-xs text-white/55">Ref. {l.payment_reference} · firmado {fmt(l.accepted_at)} · hash {l.contract_sha256.slice(0, 12)}…</p></div>
            <StatusChip tone={loanTone(l.status)}>{status ? PISAO_LOAN_STATUS_LABEL[status] : l.status}</StatusChip>
          </div>
          {l.status === 'AWAITING_PAYMENT' && !l.proof_submitted_at && <div className="mt-4 border-t border-white/10 pt-4">
            <p className="text-xs text-white/60">Esta solicitud nunca subió comprobante: no cuenta como inversión. Puedes eliminarla; solo queda el registro en auditoría.</p>
            <button type="button" disabled={busy === l.id} onClick={() => void act(l.id, { action: 'discard', id: l.id, note: 'Eliminada por superadmin: sin comprobante' }, `Eliminar definitivamente la solicitud ${l.payment_reference} de ${formatCOP(Number(l.amount_cop))} (${l.person.email ?? 'sin correo'})? No se puede deshacer.`)}
              className="mt-2 min-h-11 rounded-xl border border-red-400/40 px-4 text-sm font-semibold text-red-300 disabled:opacity-50">Eliminar solicitud sin comprobante</button>
          </div>}
          {l.status === 'PAYMENT_SUBMITTED' && <div className="mt-4 border-t border-white/10 pt-4">
            <button type="button" onClick={() => void viewProof(l.id)} className="min-h-11 rounded-xl border border-white/25 px-4 text-sm font-semibold">Ver documento</button>
            <p className="mt-2 text-xs text-white/60">Comprobante {l.proof_original_name ?? ''} subido {l.proof_submitted_at ? fmt(l.proof_submitted_at) : ''}. Verifica en tu banco, con la referencia {l.payment_reference}.</p>
            <label className="mt-3 block text-xs text-white/60" htmlFor={`rec-${l.id}`}>Monto que recibiste en tu banco (COP, solo números)</label>
            <input id={`rec-${l.id}`} inputMode="numeric" autoComplete="off" value={groupCopDigits(received[l.id] ?? '')} onChange={e => setReceived(r => ({ ...r, [l.id]: parseAmountDigits(e.target.value) }))} className="mt-1 w-full max-w-xs rounded-xl border border-white/20 bg-[#080a0c] px-3 py-2 text-sm" />
            <label className="mt-2 block text-xs text-white/60" htmlFor={`note-${l.id}`}>Nota obligatoria</label>
            <textarea id={`note-${l.id}`} rows={2} maxLength={500} value={notes[l.id] ?? ''} onChange={e => setNotes(n => ({ ...n, [l.id]: e.target.value }))} className="mt-1 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 py-2 text-sm" />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy === l.id || !/^\d+$/.test(received[l.id] ?? '')} onClick={() => void act(l.id, { action: 'confirm', id: l.id, receivedAmountCop: Number(received[l.id]), note: notes[l.id] ?? '' }, `Confirmar recibo de ${formatCOP(Number(received[l.id] ?? 0))}? Debe coincidir con ${formatCOP(Number(l.amount_cop))}.`)}
                className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50">Confirmar recibo y activar</button>
              <button type="button" disabled={busy === l.id} onClick={() => void act(l.id, { action: 'reject', id: l.id, note: notes[l.id] ?? '' }, 'Rechazar esta solicitud?')} className="min-h-11 rounded-xl border border-amber-400/40 px-4 text-sm font-semibold text-amber-200 disabled:opacity-50">Rechazar</button>
            </div></div>}
          {l.status === 'ACTIVE' && rows.length > 0 && <div className="mt-4 border-t border-white/10 pt-4">
            <table className="w-full text-left text-xs"><caption className="sr-only">Calendario</caption>
              <thead className="text-white/60"><tr><th scope="col">Mes</th><th scope="col">Vence</th><th scope="col">Interés</th><th scope="col">Capital</th><th scope="col">Estado</th></tr></thead>
              <tbody>{rows.map(r => <tr key={r.month_no} className="border-t border-white/10"><td>{r.month_no}</td><td>{r.due_date}</td><td>{formatCOP(Number(r.interest_cop))}</td><td>{formatCOP(Number(r.principal_cop))}</td><td>{r.status === 'PAID' ? 'Pagado' : isInstallmentOverdue(r) ? <span className="font-semibold text-amber-200">Vencida · {daysBetween(r.due_date, bogotaToday())} d</span> : 'Pendiente'}</td></tr>)}</tbody></table>
            {nextDue && <button type="button" disabled={busy === `${l.id}-${nextDue.month_no}`} onClick={() => void act(`${l.id}-${nextDue.month_no}`, { action: 'pay_installment', id: l.id, monthNo: nextDue.month_no, note: notes[l.id] ?? '' }, `Marcar pagada la cuota ${nextDue.month_no} (interés ${formatCOP(Number(nextDue.interest_cop))}, capital ${formatCOP(Number(nextDue.principal_cop))})?`)}
              className="mt-3 min-h-11 rounded-xl border border-[#e3b653]/50 px-4 text-sm font-semibold text-[#e3b653] disabled:opacity-50">Marcar cuota {nextDue.month_no} como pagada</button>}
          </div>}
        </li>;
      })}
    </ul>
  </div>;
}

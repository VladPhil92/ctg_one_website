'use client';

import { bogotaToday, daysBetween, isInstallmentOverdue } from '@/lib/investment/pisao-overdue';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AdminPageHeader, AdminPanel, DataTable, EmptyState, ErrorNotice, Field, Notice, StatusChip, StatusSteps, btn, type StepState, type Tone } from '@/components/admin/AdminPageUi';
import { PisaoOfferControls } from '@/components/admin/PisaoOfferControls';
import { PISAO_WITHHOLDING_RATE_PCT } from '@/lib/investment/pisao-compliance';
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
const H = '/admin/inversion/mutuos';
const GOLD = '#E0B84F';
/** Pasos del recorrido de un mutuo según su estado (solo presentación). */
function loanSteps(status: string): Array<{ label: string; state: StepState }> {
  const failed = /REJECT|CANCEL|DEFAULT|EXPIRED/.test(status);
  // REJECTED means the proof was reviewed and refused, so it stops at "Validación"; EXPIRED never got a proof, so it stops at "Comprobante".
  const at: Record<string, number> = { AWAITING_PAYMENT: 1, PAYMENT_SUBMITTED: 2, ACTIVE: 3, REJECTED: 2, EXPIRED: 1 };
  const cur = status === 'COMPLETED' ? 4 : (at[status] ?? 1);
  return ['Firmado', 'Comprobante', 'Validación', 'Activo'].map((label, idx) => ({
    label,
    state: idx < cur ? 'done' : idx === cur ? (failed ? 'failed' : 'current') : 'todo',
  }));
}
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
    <AdminPageHeader href={H} title="Mutuos PISÁO"
      description="Valida el comprobante contra tu banco, digita el monto recibido y confirma. Solo con coincidencia exacta se activa el mutuo. No mueve Saldo CTG."
      stats={[
        { label: 'Comprobantes por validar', value: toReview, tone: toReview > 0 ? 'pending' : 'success' },
        { label: 'Activos', value: activeCount, tone: 'success' },
        { label: settings?.enabled ? 'Cobro habilitado' : 'Cobro apagado', value: settings?.enabled ? 'Sí' : 'No', tone: settings?.enabled ? 'success' : 'neutral' },
      ]}
      actions={<button type="button" onClick={() => void load()} className={btn('ghost')}><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>} />
    {error && <div className="mb-4"><ErrorNotice>{error}</ErrorNotice></div>}

    <section aria-label="Cola de mutuos">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-[.18em]" style={{ color: GOLD }}>Cola de decisión</h2>
      {loans.length === 0 && !error && <EmptyState href={H} title="No hay solicitudes abiertas" text="Los mutuos firmados con comprobante aparecerán aquí para validarlos." />}
      <ul className="space-y-4">
        {loans.map(l => {
          const status = isPisaoLoanStatus(l.status) ? l.status as PisaoLoanStatus : null;
          const rows = installments.filter(i => i.loan_id === l.id);
          const nextDue = rows.find(r => r.status !== 'PAID');
          return <AdminPanel as="li" key={l.id} href={H} title={`${formatCOP(Number(l.amount_cop))} · ${l.term_months} meses`}
            hint={`${l.person.name ?? 'Sin nombre'} · ${l.person.email ?? 'sin correo'}`}
            aside={<StatusChip tone={loanTone(l.status)}>{status ? PISAO_LOAN_STATUS_LABEL[status] : l.status}</StatusChip>}>
            <StatusSteps href={H} label={`Avance del mutuo ${l.payment_reference}`} steps={loanSteps(l.status)} />
            <p className="mt-3 text-xs text-text-muted">Ref. <span className="font-mono text-white/80">{l.payment_reference}</span> · firmado {fmt(l.accepted_at)} · hash <span className="font-mono">{l.contract_sha256.slice(0, 12)}…</span></p>
            {l.status === 'AWAITING_PAYMENT' && !l.proof_submitted_at && <div className="mt-4 border-t border-white/10 pt-4">
              <Notice tone="neutral">Esta solicitud nunca subió comprobante: no cuenta como inversión. Puedes eliminarla; solo queda el registro en auditoría.</Notice>
              <button type="button" disabled={busy === l.id} onClick={() => void act(l.id, { action: 'discard', id: l.id, note: 'Eliminada por superadmin: sin comprobante' }, `Eliminar definitivamente la solicitud ${l.payment_reference} de ${formatCOP(Number(l.amount_cop))} (${l.person.email ?? 'sin correo'})? No se puede deshacer.`)}
                className={`mt-3 ${btn('danger')}`}>Eliminar solicitud sin comprobante</button>
            </div>}
            {l.status === 'PAYMENT_SUBMITTED' && <div className="mt-4 border-t border-white/10 pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => void viewProof(l.id)} className={btn('neutral')}>Ver documento</button>
                <p className="min-w-0 flex-1 text-xs text-text-muted">Comprobante {l.proof_original_name ?? ''} subido {l.proof_submitted_at ? fmt(l.proof_submitted_at) : ''}. Verifica en tu banco, con la referencia {l.payment_reference}.</p>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field id={`rec-${l.id}`} label="Monto que recibiste en tu banco" help="COP, solo números. Debe coincidir exacto con lo solicitado.">
                  {p => <input {...p} inputMode="numeric" autoComplete="off" value={groupCopDigits(received[l.id] ?? '')} onChange={e => setReceived(r => ({ ...r, [l.id]: parseAmountDigits(e.target.value) }))} />}
                </Field>
                <Field id={`note-${l.id}`} label="Nota obligatoria" help="Queda en auditoría.">
                  {p => <textarea {...p} rows={2} maxLength={500} value={notes[l.id] ?? ''} onChange={e => setNotes(n => ({ ...n, [l.id]: e.target.value }))} />}
                </Field>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" disabled={busy === l.id || !/^\d+$/.test(received[l.id] ?? '')} onClick={() => void act(l.id, { action: 'confirm', id: l.id, receivedAmountCop: Number(received[l.id]), note: notes[l.id] ?? '' }, `Confirmar recibo de ${formatCOP(Number(received[l.id] ?? 0))}? Debe coincidir con ${formatCOP(Number(l.amount_cop))}.`)}
                  className={btn('primary')}>Confirmar recibo y activar</button>
                <button type="button" disabled={busy === l.id} onClick={() => void act(l.id, { action: 'reject', id: l.id, note: notes[l.id] ?? '' }, 'Rechazar esta solicitud?')} className={btn('warn')}>Rechazar</button>
              </div></div>}
            {l.status === 'ACTIVE' && rows.length > 0 && <div className="mt-4 border-t border-white/10 pt-4">
              <DataTable href={H} caption="Calendario" compact>
                <thead><tr><th scope="col">Mes</th><th scope="col">Vence</th><th scope="col">Interés</th><th scope="col">Capital</th><th scope="col">Estado</th></tr></thead>
                <tbody>{rows.map(r => <tr key={r.month_no}><td>{r.month_no}</td><td>{r.due_date}</td><td className="whitespace-nowrap">{formatCOP(Number(r.interest_cop))}</td><td className="whitespace-nowrap">{formatCOP(Number(r.principal_cop))}</td><td>{r.status === 'PAID' ? <StatusChip tone="success">Pagado</StatusChip> : isInstallmentOverdue(r) ? <StatusChip tone="danger">Vencida · {daysBetween(r.due_date, bogotaToday())} d</StatusChip> : <StatusChip tone="pending">Pendiente</StatusChip>}</td></tr>)}</tbody>
              </DataTable>
              {nextDue && <button type="button" disabled={busy === `${l.id}-${nextDue.month_no}`} onClick={() => void act(`${l.id}-${nextDue.month_no}`, { action: 'pay_installment', id: l.id, monthNo: nextDue.month_no, note: notes[l.id] ?? '' }, `Marcar pagada la cuota ${nextDue.month_no} (interés ${formatCOP(Number(nextDue.interest_cop))}, capital ${formatCOP(Number(nextDue.principal_cop))})?`)}
                className={`mt-3 ${btn('ghost')}`}>Marcar cuota {nextDue.month_no} como pagada</button>}
            </div>}
          </AdminPanel>;
        })}
      </ul>
    </section>

    <h2 className="mb-1 mt-8 text-xs font-semibold uppercase tracking-[.18em]" style={{ color: GOLD }}>Controles</h2>
    <AdminPanel href={H} title="Habilitación del cobro" label="Habilitación"
      hint="Enciende o apaga la oferta de mutuos con el texto de contrato aprobado."
      aside={<StatusChip tone={settings?.enabled ? 'success' : 'neutral'}>{settings?.enabled ? 'HABILITADO' : 'APAGADO'}</StatusChip>}>
      <p className="mb-2 text-sm text-text-muted">Retención en la fuente sobre intereses: <strong className="text-white">{PISAO_WITHHOLDING_RATE_PCT} %</strong>.</p>
      <p className="text-sm text-text-muted">Cobro de mutuos: <strong className="text-white">{settings?.enabled ? 'HABILITADO' : 'APAGADO'}</strong>{settings?.approved_contract_version ? ` · contrato ${settings.approved_contract_version}` : ''}</p>
      {pending.length > 0 && <div className="mt-3"><Notice>Campos del contrato sin completar: {pending.join(', ')}. No se puede habilitar hasta completarlos.</Notice></div>}
      <div className="mt-3 max-w-xl"><Field id="pisao-reason" label="Motivo" help="Mínimo 10 caracteres.">{p => <input {...p} value={reason} onChange={e => setReason(e.target.value)} />}</Field></div>
      <button type="button" disabled={busy === 'settings'} onClick={() => void act('settings', { action: 'settings', enabled: !settings?.enabled, note: reason }, settings?.enabled ? 'Apagar el cobro de mutuos?' : 'Habilitar el cobro de mutuos con el texto de contrato actual?')}
        className={`mt-3 ${btn('ghost')}`}>{settings?.enabled ? 'Apagar' : 'Habilitar'}</button>
    </AdminPanel>
    <AdminPanel href={H} title="Doble aprobación" label="Doble aprobación" hint="Solo si la doble aprobación está encendida; el ID se usa una vez.">
      <div className="max-w-xl"><Field id="pisao-approval" label="ID de aprobación">{p => <input {...p} value={approvalId} onChange={e => setApprovalId(e.target.value)} />}</Field></div>
    </AdminPanel>
    <PisaoOfferControls />
    <PisaoUsuryReview />
  </div>;
}

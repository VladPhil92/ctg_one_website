'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminPageHeader, EmptyState, StatusChip } from '@/components/admin/AdminPageUi';

type Req = {
  id: string; action: string; target_id: string; payload: Record<string, unknown>; reason: string; requested_by: string;
  status: string; decision_note: string | null; expires_at: string; created_at: string;
};
type State = { me: string; role: string; gate: { enabled: boolean; reason: string | null }; requests: Req[] };
const field = 'mt-1 block w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white';
const ACTIONS: Record<string, string> = {
  PISAO_CONFIRM_PAYMENT: 'Mutuo PISÁO: confirmar pago recibido (payload {"receivedAmountCop": monto})',
  PISAO_PAY_INSTALLMENT: 'Mutuo PISÁO: marcar cuota pagada (payload {"monthNo": n})',
  PISAO_SETTINGS: 'Mutuo PISÁO: encender o apagar el cobro (payload {"enabled": true|false})',
};
const ERRORS: Record<string, string> = {
  NEEDS_SECOND_APPROVER: 'No se puede encender: no hay una segunda persona con rol SUPER_ADMIN o FINANCE_ADMIN. Asígnala primero en Roles.',
  REASON_REQUIRED: 'Escribe el motivo (mínimo 10 caracteres).', GATE_OFF: 'La doble aprobación está apagada.', SELF_APPROVAL_FORBIDDEN: 'No puedes aprobar tu propia solicitud.',
  STATE_INVALID: 'La solicitud ya no está pendiente o venció.', FORBIDDEN: 'Sin permiso para esta acción.', TOO_MANY_OPEN: 'Tienes demasiadas solicitudes abiertas.',
};

export default function AdminApprovalsPage() {
  const [data, setData] = useState<State | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [action, setAction] = useState('PISAO_CONFIRM_PAYMENT');
  const [target, setTarget] = useState('');
  const [payload, setPayload] = useState('{}');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/approvals', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      setData(await res.json());
    } catch { setMsg('No se pudo cargar (solo SUPER_ADMIN o FINANCE_ADMIN).'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/admin/approvals', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    setMsg(res.ok ? 'Guardado.' : ERRORS[out.error] ?? 'La acción falló.');
    await load();
  }
  function submitRequest() {
    let parsed: unknown;
    try { parsed = JSON.parse(payload); } catch { setMsg('El payload no es JSON válido.'); return; }
    void post({ action: 'request', approvalAction: action, target, payload: parsed, reason });
  }

  return (
    <div className="space-y-8 text-white">
      <AdminPageHeader href="/admin/aprobaciones" title="Doble aprobación" stats={[{ label: data?.gate.enabled ? 'Encendida' : 'Apagada', value: data?.gate.enabled ? 'Sí' : 'No', tone: data?.gate.enabled ? 'success' : 'neutral' }, { label: 'Pendientes', value: (data?.requests ?? []).filter(r => r.status === 'PENDING').length, tone: 'pending' }]} description={<>
        
        Cuando está encendida, las operaciones sensibles listadas abajo necesitan que una segunda persona (SUPER_ADMIN o FINANCE_ADMIN) apruebe antes de ejecutarse. Está apagada por defecto y no se puede encender si no existe esa segunda persona, para no bloquearte. Apagarla siempre es posible para un SUPER_ADMIN y queda en auditoría.
      </>} />
      {msg && <p role="status" className="text-sm text-[#f0c668]">{msg}</p>}
      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Estado: {data?.gate.enabled ? 'ENCENDIDA' : 'APAGADA'}</h2>
        {data?.role === 'SUPER_ADMIN' && (<>
          <label className="mt-3 block text-xs">Motivo (mínimo 10 caracteres)<input className={field} value={reason} onChange={e => setReason(e.target.value)} /></label>
          <div className="mt-3 flex gap-3">
            <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]" onClick={() => void post({ action: 'set_gate', enabled: true, reason })}>Encender</button>
            <button type="button" className="min-h-11 rounded-xl border border-white/20 px-4 text-sm" onClick={() => void post({ action: 'set_gate', enabled: false, reason })}>Apagar</button>
          </div>
        </>)}
      </section>
      {data?.role === 'SUPER_ADMIN' && data.gate.enabled && (
        <section className="rounded-2xl border border-white/10 p-5">
          <h2 className="text-lg font-semibold text-[#f0c668]">Pedir una aprobación</h2>
          <label className="mt-3 block text-xs">Operación
            <select className={field} value={action} onChange={e => setAction(e.target.value)}>{Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          {action !== 'PISAO_SETTINGS' && <label className="mt-2 block text-xs">ID del mutuo (uuid)<input className={field} value={target} onChange={e => setTarget(e.target.value.trim())} /></label>}
          <label className="mt-2 block text-xs">Payload exacto que vas a ejecutar<input className={field} value={payload} onChange={e => setPayload(e.target.value)} /></label>
          <label className="mt-2 block text-xs">Motivo (mínimo 10 caracteres)<input className={field} value={reason} onChange={e => setReason(e.target.value)} /></label>
          <button type="button" className="mt-3 min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]" onClick={submitRequest}>Pedir aprobación</button>
          <p className="mt-2 text-xs text-white/55">Cuando otra persona la apruebe, copia el ID de la solicitud y pégalo en la pantalla de la operación. Sirve una sola vez y vence en 24 horas.</p>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#f0c668]">Solicitudes</h2>
        <label className="block text-xs">Nota de decisión (opcional)<input className={field} value={note} maxLength={300} onChange={e => setNote(e.target.value)} /></label>
        {data?.requests.length === 0 && <EmptyState href="/admin/aprobaciones" title="Sin solicitudes" text="Cuando alguien pida una aprobación aparecerá aquí." />}
        {data?.requests.map(r => (
          <div key={r.id} className="rounded-2xl border border-white/10 p-4 text-sm">
            <p className="flex flex-wrap items-center gap-2 font-medium">{ACTIONS[r.action] ?? r.action} <StatusChip tone={r.status === 'PENDING' ? 'pending' : r.status === 'APPROVED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'neutral'}>{r.status === 'PENDING' ? 'Pendiente' : r.status === 'APPROVED' ? 'Aprobada' : r.status === 'REJECTED' ? 'Rechazada' : r.status}</StatusChip></p>
            <p className="text-xs text-white/60">ID {r.id} · mutuo {r.target_id} · payload {JSON.stringify(r.payload)}</p>
            <p className="mt-1">{r.reason}</p>
            {r.status === 'PENDING' && new Date(r.expires_at) > new Date() && r.requested_by !== data.me && (
              <div className="mt-2 flex gap-3">
                <button type="button" className="min-h-11 rounded-lg bg-[#e3b653] px-3 text-xs font-bold text-[#171207]" onClick={() => void post({ action: 'approve', id: r.id, note })}>Aprobar</button>
                <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void post({ action: 'reject', id: r.id, note })}>Rechazar</button>
              </div>
            )}
            {r.status === 'PENDING' && r.requested_by === data.me && <p className="mt-2 text-xs text-white/55">Esperando a otra persona.</p>}
          </div>
        ))}
      </section>
    </div>
  );
}

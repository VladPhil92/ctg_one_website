'use client';

import { AdminPageHeader, EmptyState, StatusChip } from '@/components/admin/AdminPageUi';
import { useCallback, useEffect, useState } from 'react';
import { AccelerationApplicationsAdmin } from '@/components/admin/AccelerationApplicationsAdmin';

type Policy = { enabled: boolean; credit_cents_per_referral: number; max_rewarded_referrals: number; version: number };
type Event = { id: string; credit_cents: number; status: string; created_at: string; policy_version: number };
const field = 'mt-1 block w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white';

export default function AdminReferralRewardsPage() {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [points, setPoints] = useState('0');
  const [cap, setCap] = useState('0');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/accelerate-rewards', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      const data = await res.json();
      setPolicy(data.policy); setEvents(data.events);
      setPoints(String(Math.round(Number(data.policy.credit_cents_per_referral) / 100))); setCap(String(data.policy.max_rewarded_referrals));
    } catch { setMsg('No se pudo cargar (solo superadmin).'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/admin/accelerate-rewards', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    setMsg(res.ok ? 'Guardado.' : 'La acción falló.');
    await load();
  }
  const save = (enabled: boolean) => post({ action: 'set_policy', enabled, creditCentsPerReferral: Number(points) * 100, maxRewardedReferrals: Number(cap) });

  return (
    <div className="space-y-8 text-white">
      <AdminPageHeader href="/admin/referidos" title="Crédito de aceleración por referidos" stats={[{ label: policy?.enabled ? 'Política encendida' : 'Política apagada', value: policy?.enabled ? 'Sí' : 'No', tone: policy?.enabled ? 'success' : 'neutral' }, { label: 'Eventos', value: events.length, tone: 'info' }]} description="CTG Accelerate es el sistema oficial de referidos. Registra cuánto crédito de aceleración tendría quien invita. No lo aplica a contratos, saldo ni CTGO; la aplicación requiere aprobación contractual y presupuesto. Las cifras son configuración, no una tarifa aprobada. Consulta con tu abogado antes de encender." />
      {msg && <p role="status" className="text-sm text-[#f0c668]">{msg}</p>}
      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Política (versión {policy?.version ?? '—'}) · {policy?.enabled ? 'ENCENDIDA' : 'APAGADA'}</h2>
        <label className="mt-3 block text-xs">Crédito por referido verificado (COP)<input className={field} inputMode="numeric" value={points} onChange={e => setPoints(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="mt-3 block text-xs">Máximo de referidos premiados por persona<input className={field} inputMode="numeric" value={cap} onChange={e => setCap(e.target.value.replace(/\D/g, ''))} /></label>
        <div className="mt-4 flex gap-3">
          <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]" onClick={() => void save(true)}>Guardar y encender</button>
          <button type="button" className="min-h-11 rounded-xl border border-white/20 px-4 text-sm" onClick={() => void save(false)}>Apagar</button>
        </div>
      </section>
      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Eventos recientes</h2>
        {events.length === 0 && <div className="mt-3"><EmptyState href="/admin/referidos" title="Aún no hay eventos" text="Los referidos verificados aparecerán aquí." /></div>}
        {events.map(e => (
          <div key={e.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{(e.credit_cents / 100).toLocaleString('es-CO')} COP · <StatusChip tone={e.status === 'ELIGIBLE' ? 'success' : e.status === 'REVERSED' ? 'danger' : 'neutral'}>{e.status === 'ELIGIBLE' ? 'Elegible' : e.status === 'REVERSED' ? 'Revertido' : e.status}</StatusChip> · política v{e.policy_version} · {new Date(e.created_at).toLocaleDateString('es-CO')}</span>
            {e.status === 'ELIGIBLE' && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => { const reason = window.prompt('Motivo del reverso (obligatorio)'); if (reason) void post({ action: 'reverse_event', id: e.id, reason }); }}>Revertir</button>}
          </div>
        ))}
      </section>
      <AccelerationApplicationsAdmin />
    </div>
  );
}

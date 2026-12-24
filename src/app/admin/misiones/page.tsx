'use client';

import { AdminPageHeader, EmptyState } from '@/components/admin/AdminPageUi';
import { useCallback, useEffect, useState } from 'react';

type Program = { enabled: boolean; budget_ctgo: number; version: number };
type Mission = { code: string; title: string; verification: string; reward_ctgo: number; active: boolean };
type Completion = { id: string; mission_code: string; reward_ctgo: number; status: string; created_at: string };
const field = 'mt-1 block w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white';

export default function AdminCtgoMissionsPage() {
  const [program, setProgram] = useState<Program | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [completions, setCompletions] = useState<Completion[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [budget, setBudget] = useState('0');
  const [rewards, setRewards] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/ctgo-missions', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      const data = await res.json();
      setProgram(data.program); setMissions(data.missions); setCompletions(data.completions);
      setBudget(String(data.program.budget_ctgo));
      setRewards(Object.fromEntries((data.missions as Mission[]).map(m => [m.code, String(m.reward_ctgo)])));
    } catch { setMsg('No se pudo cargar (solo superadmin).'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/admin/ctgo-missions', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    setMsg(res.ok ? 'Guardado.' : 'La acción falló.');
    await load();
  }

  return (
    <div className="space-y-8 text-white">
      <AdminPageHeader href="/admin/misiones" title="Misiones con CTGO" stats={[{ label: program?.enabled ? 'Programa encendido' : 'Programa apagado', value: program?.enabled ? 'Sí' : 'No', tone: program?.enabled ? 'success' : 'neutral' }]} description="Registra cuántos CTGO enteros debería el programa a quien completa una misión. No transfiere tokens, no acredita saldos y no toca contratos. Los montos son configuración, no una tarifa aprobada. Consulta con tu abogado antes de encender." />
      {msg && <p role="status" className="text-sm text-[#f0c668]">{msg}</p>}
      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Programa (versión {program?.version ?? '—'}) · {program?.enabled ? 'ENCENDIDO' : 'APAGADO'}</h2>
        <label className="mt-3 block text-xs">Presupuesto total (CTGO enteros)<input className={field} inputMode="numeric" value={budget} onChange={e => setBudget(e.target.value.replace(/\D/g, ''))} /></label>
        <div className="mt-4 flex gap-3">
          <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]" onClick={() => void post({ action: 'set_program', enabled: true, budgetCtgo: Number(budget) })}>Guardar y encender</button>
          <button type="button" className="min-h-11 rounded-xl border border-white/20 px-4 text-sm" onClick={() => void post({ action: 'set_program', enabled: false, budgetCtgo: Number(budget) })}>Apagar</button>
        </div>
      </section>
      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Misiones</h2>
        {missions.map(m => (
          <div key={m.code} className="mt-4 text-sm">
            <p>{m.title} · {m.verification} · {m.active ? 'ACTIVA' : 'inactiva'}</p>
            <label className="mt-1 block text-xs">Recompensa (CTGO enteros)<input className={field} inputMode="numeric" value={rewards[m.code] ?? '0'} onChange={e => setRewards(r => ({ ...r, [m.code]: e.target.value.replace(/\D/g, '') }))} /></label>
            <div className="mt-2 flex gap-3">
              <button type="button" className="min-h-11 rounded-lg bg-[#e3b653] px-3 text-xs font-bold text-[#171207]" onClick={() => void post({ action: 'set_mission', code: m.code, rewardCtgo: Number(rewards[m.code] ?? 0), active: true })}>Guardar y activar</button>
              <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void post({ action: 'set_mission', code: m.code, rewardCtgo: Number(rewards[m.code] ?? 0), active: false })}>Desactivar</button>
            </div>
          </div>
        ))}
      </section>
      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="text-lg font-semibold text-[#f0c668]">Completadas recientes</h2>
        {completions.length === 0 && <div className="mt-3"><EmptyState href="/admin/misiones" title="Aún no hay misiones completadas" text="Cuando alguien complete una misión aparecerá aquí." /></div>}
        {completions.map(c => (
          <div key={c.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{c.mission_code} · {c.reward_ctgo} CTGO · {c.status} · {new Date(c.created_at).toLocaleDateString('es-CO')}</span>
            {c.status === 'ACCRUED' && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => { const reason = window.prompt('Motivo del reverso (obligatorio)'); if (reason) void post({ action: 'reverse_completion', id: c.id, reason }); }}>Revertir</button>}
          </div>
        ))}
      </section>
    </div>
  );
}

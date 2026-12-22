'use client';

import { useCallback, useEffect, useState } from 'react';

type Settings = { enabled: boolean; budget_cents: number; reason: string | null };
type App = { id: string; loan_id: string; amount_cop: number; credit_cents: number; status: string; created_at: string };
type Loan = { id: string; amount_cop: number; term_months: number; payment_reference: string; acceleration_allowed: boolean };
const field = 'mt-1 block w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white';
const cop = (n: number) => new Intl.NumberFormat('es-CO').format(n);

/** Control de superadmin: interruptor, presupuesto, mutuos que permiten aceleración y cola de solicitudes. Apagado por defecto. */
export function AccelerationApplicationsAdmin() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [committed, setCommitted] = useState(0);
  const [apps, setApps] = useState<App[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [budget, setBudget] = useState('0');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/accelerate-applications', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      const d = await res.json();
      setSettings(d.settings); setCommitted(d.committedCents); setApps(d.applications); setLoans(d.loans);
      setBudget(String(Math.round(Number(d.settings.budget_cents) / 100)));
    } catch { setMsg('No se pudo cargar la aplicación de crédito.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/admin/accelerate-applications', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setMsg(res.ok ? 'Guardado.' : `La acción falló${data.error ? `: ${data.error}` : ''}.`);
    await load();
  }
  const ask = (label: string) => window.prompt(label)?.trim() || null;

  return (
    <section className="rounded-2xl border border-white/10 p-5">
      <h2 className="text-lg font-semibold text-[#f0c668]">Aplicar crédito a mutuos · {settings?.enabled ? 'ENCENDIDO' : 'APAGADO'}</h2>
      <p className="mt-1 text-xs text-white/60">Reduce el capital pendiente de un mutuo PISÁO que permita el prepago por acuerdo escrito. No mueve dinero ni CTGO. Consulta con tu abogado antes de encender.</p>
      {msg && <p role="status" className="mt-2 text-sm text-[#f0c668]">{msg}</p>}
      <p className="mt-3 text-sm">Presupuesto: {cop((settings?.budget_cents ?? 0) / 100)} COP · Comprometido: {cop(committed / 100)} COP</p>
      <label className="mt-3 block text-xs">Presupuesto total (COP)<input className={field} inputMode="numeric" value={budget} onChange={e => setBudget(e.target.value.replace(/\D/g, ''))} /></label>
      <div className="mt-3 flex gap-3">
        <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]" onClick={() => { const r = ask('Motivo para encender (mínimo 10 caracteres)'); if (r) void post({ action: 'settings', enabled: true, budgetCents: Number(budget) * 100, note: r }); }}>Guardar y encender</button>
        <button type="button" className="min-h-11 rounded-xl border border-white/20 px-4 text-sm" onClick={() => void post({ action: 'settings', enabled: false, budgetCents: Number(budget) * 100, note: 'Apagado por superadmin' })}>Apagar</button>
      </div>

      <h3 className="mt-6 text-sm font-semibold">Mutuos activos</h3>
      {loans.length === 0 && <p className="mt-1 text-sm text-white/60">No hay mutuos activos.</p>}
      {loans.map(l => (
        <div key={l.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{l.payment_reference} · {cop(l.amount_cop)} COP · {l.term_months} meses · {l.acceleration_allowed ? 'permite aceleración' : 'no permite'}</span>
          <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => { const n = ask(l.acceleration_allowed ? 'Motivo para quitar el permiso' : 'Adenda o acuerdo escrito que permite el prepago (referencia)'); if (n) void post({ action: 'allow_loan', id: l.id, allowed: !l.acceleration_allowed, note: n }); }}>{l.acceleration_allowed ? 'Quitar permiso' : 'Permitir'}</button>
        </div>
      ))}

      <h3 className="mt-6 text-sm font-semibold">Solicitudes</h3>
      {apps.length === 0 && <p className="mt-1 text-sm text-white/60">Aún no hay solicitudes.</p>}
      {apps.map(a => (
        <div key={a.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{cop(a.amount_cop)} COP · {a.status} · {new Date(a.created_at).toLocaleDateString('es-CO')}</span>
          <span className="flex gap-2">
            {a.status === 'REQUESTED' && <>
              <button type="button" className="min-h-11 rounded-lg bg-[#e3b653] px-3 text-xs font-bold text-[#171207]" onClick={() => { const n = ask('Nota de aprobación'); if (n) void post({ action: 'approve', id: a.id, note: n }); }}>Aprobar</button>
              <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => { const n = ask('Motivo del rechazo'); if (n) void post({ action: 'reject', id: a.id, note: n }); }}>Rechazar</button>
            </>}
            {a.status === 'APPLIED' && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => { const n = ask('Motivo del reverso'); if (n) void post({ action: 'reverse', id: a.id, note: n }); }}>Revertir</button>}
          </span>
        </div>
      ))}
    </section>
  );
}

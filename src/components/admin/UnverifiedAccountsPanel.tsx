'use client';

import { useCallback, useEffect, useState } from 'react';

type Account = {
  user_id: string; email: string; full_name: string | null; created_at: string; age_days: number;
  reminder_count: number; last_reminder_at: string | null;
  closure_id: string | null; closure_grace_ends_at: string | null; blockers: string[];
};
type Closure = {
  id: string; user_id: string; email_masked: string; reason: string; status: string;
  grace_ends_at: string; created_at: string;
};

const BLOCKERS: Record<string, string> = {
  PROFILE_STATE: 'Rol o estado KYC distinto', PRIVILEGED_ROLE: 'Rol privilegiado', KYC_ACTIVITY: 'Inició KYC',
  WALLET_BALANCE: 'Tiene saldo', WALLET_ACTIVITY: 'Movimientos de wallet', INVESTMENT_ACTIVITY: 'Actividad de inversión',
  INTEREST_REQUESTS: 'Solicitudes de interés', COMMERCIAL_ACTIVITY: 'Compras o aportes', REWARD_ACTIVITY: 'Puntos Rewards',
  ACCOUNT_NOT_FOUND: 'Cuenta inexistente',
};
const date = (v: string) => new Date(v).toLocaleDateString('es-CO');

export function UnverifiedAccountsPanel() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [closures, setClosures] = useState<Closure[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [confirmations, setConfirmations] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmBatch, setConfirmBatch] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/account-followup', { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'No se pudo consultar.');
    setAccounts(data.accounts); setClosures(data.closures);
  }, []);
  useEffect(() => { void load().catch(e => setMessage(e.message)).finally(() => setBusy(false)); }, [load]);

  async function act(body: Record<string, unknown>, done: string, after?: (data: Record<string, number>) => string) {
    setBusy(true); setMessage('');
    try {
      const res = await fetch('/api/admin/account-followup', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) {
        const why = Array.isArray(data.blockers) ? ` (${data.blockers.map((b: string) => BLOCKERS[b] ?? b).join(', ')})` : '';
        throw new Error((data.error ?? 'No se pudo completar.') + why);
      }
      await load(); setMessage(after ? after(data) : done);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Error de conexión.'); }
    finally { setBusy(false); }
  }

  const scheduled = closures.filter(c => c.status === 'SCHEDULED');
  const now = Date.now();
  const DAY = 7 * 24 * 3600 * 1000;
  const eligible = (a: Account) => !a.last_reminder_at || now - new Date(a.last_reminder_at).getTime() > DAY;
  const eligibleIds = accounts.filter(eligible).map(a => a.user_id);
  const chosen = selected.filter(id => eligibleIds.includes(id));
  const sendBatch = () => { setConfirmBatch(false); void act({ action: 'remind_batch', userIds: chosen },
    '', d => `Recordatorios en cola: ${d.queued} con correo, ${d.inAppOnly} solo en el dashboard (sin avisos por correo), ${d.tooRecent} omitidos por recientes, ${d.notEligible} ya no pendientes.`)
    .then(() => setSelected([])); };
  return <section className="space-y-8">
    {message && <p role="status" className="rounded-lg border border-white/10 p-3 text-sm text-white">{message}</p>}

    <div>
      <h2 className="mb-3 text-xl font-bold text-white">Bajas programadas</h2>
      {scheduled.length === 0 ? <p className="text-sm text-text-dim">No hay bajas programadas.</p> : <ul className="space-y-3">
        {scheduled.map(c => {
          const ready = new Date(c.grace_ends_at).getTime() <= now;
          return <li key={c.id} className="space-y-2 rounded-lg border border-white/10 p-4 text-sm">
            <p className="text-white">{c.email_masked} · gracia hasta {date(c.grace_ends_at)} {ready ? '(vencida)' : ''}</p>
            <p className="text-text-dim">Motivo: {c.reason}</p>
            <div className="flex flex-wrap items-end gap-2">
              <input className="accountFile" placeholder="Motivo de cancelación" value={reasons[c.id] ?? ''}
                onChange={e => setReasons({ ...reasons, [c.id]: e.target.value })} aria-label="Motivo de cancelación" />
              <button className="rounded border p-2" disabled={busy || (reasons[c.id] ?? '').trim().length < 5}
                onClick={() => void act({ action: 'cancel_closure', closureId: c.id, reason: reasons[c.id].trim() }, 'Baja cancelada.')}>
                Cancelar baja</button>
              {ready && <>
                <input className="accountFile" placeholder="Escribe ELIMINAR" value={confirmations[c.id] ?? ''}
                  onChange={e => setConfirmations({ ...confirmations, [c.id]: e.target.value })} aria-label="Confirmación de eliminación" />
                <button className="rounded border border-red-500/50 p-2 text-red-300" disabled={busy || confirmations[c.id] !== 'ELIMINAR'}
                  onClick={() => void act({ action: 'finalize_closure', closureId: c.id, confirmation: 'ELIMINAR' }, 'Cuenta eliminada.')}>
                  Eliminar definitivamente</button>
              </>}
            </div>
          </li>;
        })}
      </ul>}
    </div>

    <div>
      <h2 className="mb-3 text-xl font-bold text-white">Cuentas sin documento de identidad</h2>
      <p className="mb-3 text-xs text-text-dim">
        El recordatorio aparece en el dashboard del usuario y se envía por correo en unos minutos con un enlace para subir el documento.
        No se repite a la misma cuenta antes de 7 días y se omite el correo a quienes desactivaron los avisos.
        La baja se programa con periodo de gracia de 30 días y solo procede en cuentas sin saldo, actividad ni solicitudes.
      </p>
      {accounts.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <button className="rounded border p-2" disabled={busy} onClick={() => setSelected(selected.length ? [] : eligibleIds.slice(0, 50))}>
          {selected.length ? 'Quitar selección' : `Seleccionar elegibles (${Math.min(eligibleIds.length, 50)})`}</button>
        {!confirmBatch
          ? <button className="rounded border border-amber-400/60 p-2 text-amber-200" disabled={busy || chosen.length === 0} onClick={() => setConfirmBatch(true)}>
            Enviar recordatorio a seleccionados ({chosen.length})</button>
          : <><span className="text-white">¿Enviar correo a {chosen.length} {chosen.length === 1 ? 'usuario' : 'usuarios'}?</span>
            <button className="rounded border border-amber-400/60 p-2 text-amber-200" disabled={busy} onClick={sendBatch}>Sí, enviar</button>
            <button className="rounded border p-2" onClick={() => setConfirmBatch(false)}>Cancelar</button></>}
      </div>}
      {accounts.length === 0 ? <p className="text-sm text-text-dim">{busy ? 'Cargando…' : 'No hay cuentas pendientes de documento.'}</p> :
        <div className="overflow-x-auto rounded-lg border border-white/10"><table className="w-full text-sm">
          <thead><tr>{['', 'Usuario', 'Registro', 'Antigüedad', 'Recordatorios', 'Acciones'].map(h =>
            <th key={h} className="px-4 py-3 text-left text-[10px] uppercase tracking-[0.12em] text-text-dim">{h}</th>)}</tr></thead>
          <tbody>{accounts.map(a => {
            const blocked = a.blockers.length > 0;
            const reason = reasons[a.user_id] ?? '';
            return <tr key={a.user_id} className="border-t border-white/10 align-top">
              <td className="px-4 py-3"><input type="checkbox" aria-label={`Seleccionar ${a.email}`} disabled={!eligible(a)}
                checked={selected.includes(a.user_id)} onChange={e => { setConfirmBatch(false);
                  setSelected(e.target.checked ? [...selected, a.user_id] : selected.filter(x => x !== a.user_id)); }} /></td>
              <td className="px-4 py-3 text-white">{a.full_name ?? '—'}<br /><span className="text-text-dim">{a.email}</span></td>
              <td className="px-4 py-3 text-text-dim">{date(a.created_at)}</td>
              <td className="px-4 py-3 text-white">{a.age_days} días</td>
              <td className="px-4 py-3 text-text-dim">{a.reminder_count}{a.last_reminder_at ? ` · último ${date(a.last_reminder_at)}` : ''}</td>
              <td className="space-y-2 px-4 py-3">
                <button className="rounded border p-2" disabled={busy}
                  onClick={() => { if (window.confirm(`¿Enviar recordatorio por correo a ${a.email}?`)) void act({ action: 'remind', userId: a.user_id }, 'Recordatorio en cola: llegará por correo en unos minutos y aparece en su dashboard.'); }}>
                  Enviar recordatorio</button>
                {a.closure_id ? <p className="text-amber-300">Baja programada · gracia hasta {date(a.closure_grace_ends_at!)}</p>
                  : blocked ? <p className="text-text-dim">No se puede dar de baja: {a.blockers.map(b => BLOCKERS[b] ?? b).join(', ')}</p>
                  : <div className="flex flex-wrap gap-2">
                    <input className="accountFile" placeholder="Motivo de la baja (mín. 10 caracteres)" value={reason}
                      onChange={e => setReasons({ ...reasons, [a.user_id]: e.target.value })} aria-label="Motivo de la baja" />
                    <button className="rounded border border-red-500/50 p-2 text-red-300" disabled={busy || reason.trim().length < 10}
                      onClick={() => void act({ action: 'schedule_closure', userId: a.user_id, reason: reason.trim() }, 'Baja programada con periodo de gracia.')}>
                      Solicitar eliminación</button>
                  </div>}
              </td>
            </tr>;
          })}</tbody></table></div>}
    </div>
  </section>;
}

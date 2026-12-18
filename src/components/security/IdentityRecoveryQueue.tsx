'use client';

import { useCallback, useEffect, useState } from 'react';

type Item = { id: string; user_id: string; status: string; reason: string; created_at: string };
type Summary = { event_type: string; event_count: number };
const reasons: Record<string,string> = { lost_email: 'Correo anterior inaccesible',
  duplicate_identity: 'Identidad duplicada', other: 'Otro' };
const events: Record<string,string> = { recovery_requested: 'Solicitudes', recovery_started: 'Revisiones iniciadas',
  recovery_closed: 'Revisiones cerradas', duplicate_document: 'Documento duplicado',
  identity_match_review: 'Coincidencia por revisar' };

export function IdentityRecoveryQueue() {
  const [items, setItems] = useState<Item[]>([]);
  const [summary, setSummary] = useState<Summary[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);
  const load = useCallback(async () => {
    const res = await fetch('/api/admin/identity-recovery', { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) { setItems([]); setSummary([]); throw new Error(data.error ?? 'No se pudo consultar.'); }
    setItems(data.requests); setSummary(data.summary);
  }, []);
  useEffect(() => {
    void load().catch(e => setMessage(e.message)).finally(() => setBusy(false));
  }, [load]);
  async function act(id: string, action: string) {
    setBusy(true); setMessage('');
    try {
      const res = await fetch('/api/admin/identity-recovery', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'No se pudo actualizar.');
      await load(); setMessage('Estado actualizado.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Error de conexión.'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4">
    {message && <p role="status">{message}</p>}
    <h2 className="text-xl font-bold">Actividad de los últimos 7 días</h2>
    {summary.length ? <ul>{summary.map(e => <li key={e.event_type}>{events[e.event_type] ?? e.event_type}: {e.event_count}</li>)}</ul>
      : <p>Sin eventos registrados para mostrar.</p>}
    <h2 className="text-xl font-bold">Solicitudes abiertas</h2>
    {!busy && !items.length && !message && <p>No hay solicitudes abiertas.</p>}
    {items.map(item => <article key={item.id} className="space-y-2 rounded border border-white/20 p-4">
      <p>Referencia de cuenta {item.user_id}</p>
      <p>{reasons[item.reason] ?? item.reason} · {item.status === 'open' ? 'Abierta' : 'En revisión'}</p>
      <p>{new Date(item.created_at).toLocaleString('es-CO')}</p>
      {item.status === 'open' ? <button disabled={busy} onClick={() => void act(item.id,'start')}>Iniciar revisión</button>
        : <div className="flex flex-wrap gap-4">
          <button disabled={busy} onClick={() => void act(item.id,'recovery_guidance')}>Cerrar con orientación</button>
          <button disabled={busy} onClick={() => void act(item.id,'unable_to_verify')}>Cerrar sin verificar</button>
          <button disabled={busy} onClick={() => void act(item.id,'resolved_externally')}>Cerrar resuelta externamente</button>
        </div>}
    </article>)}
  </section>;
}

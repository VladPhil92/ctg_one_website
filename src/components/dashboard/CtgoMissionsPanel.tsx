'use client';

import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';

type Mission = { code: string; title: string; description: string; rewardCtgo: number; status: 'OPEN' | 'ACCRUED' | 'REVERSED' };
type Data = { program: { enabled: boolean }; missions: Mission[]; totals: { accruedCtgo: number } };
const n = new Intl.NumberFormat('es-CO');
const label = { OPEN: 'Pendiente', ACCRUED: 'Completada', REVERSED: 'Revertida' } as const;

/** Misiones con CTGO. Solo registran lo que ganarías: aún no se entrega CTGO. */
export function CtgoMissionsPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch('/api/participation/missions', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        const body = await res.json();
        if (!res.ok || !body.ok) throw new Error('read');
        setData(body);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    })();
    return () => controller.abort();
  }, []);

  return (
    <section className="accountPanel">
      <div className="accountPanelHeader"><div>
        <p className="accountMicro"><Target size={12} aria-hidden="true" /> Misiones</p>
        <h2>Misiones con CTGO</h2>
        <p>Acciones sencillas que fortalecen la comunidad. Ninguna depende de cuánto inviertas ni de comprar CTGO.</p>
      </div></div>
      {failed ? <p className="text-sm text-white/65" role="alert">No pudimos consultar tus misiones. Intenta más tarde.</p>
        : !data ? <p className="text-sm text-white/55" role="status">Consultando…</p>
        : !data.program.enabled ? <p className="text-sm text-white/75">Las misiones todavía no están activas. Te avisaremos cuando abran.</p>
        : (
          <>
            <ul className="mt-3 space-y-3">
              {data.missions.map(m => (
                <li key={m.code} className="rounded-xl border border-white/10 p-3 text-sm">
                  <p className="font-semibold text-white">{m.title} · {n.format(m.rewardCtgo)} CTGO <span className="text-white/60">({label[m.status]})</span></p>
                  <p className="text-white/65">{m.description}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-white">Registrado a tu favor: {n.format(data.totals.accruedCtgo)} CTGO</p>
            <p className="mt-1 text-xs text-white/60">Es un registro, no una entrega: todavía no se transfiere CTGO ni se acredita a ninguna cuenta. Las misiones y montos pueden cambiar o pausarse.</p>
          </>
        )}
    </section>
  );
}

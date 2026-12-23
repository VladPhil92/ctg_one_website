'use client';

import { useMemo, useState } from 'react';
import { formatCents } from '@/lib/format';
import { summarizeActivityByMonth } from '@/lib/wallet/activity-chart';
import type { WalletOverviewActivityItem } from '@/lib/wallet/domain';
import styles from './AreaVisual.module.css';

const monthLabel = (key: string) =>
  new Date(`${key}-15T12:00:00-05:00`).toLocaleDateString('es-CO', { month: 'short', timeZone: 'America/Bogota' });

export function WalletActivityChart({ items }: { items: WalletOverviewActivityItem[] }) {
  const months = useMemo(() => summarizeActivityByMonth(items), [items]);
  const [picked, setPicked] = useState<string | null>(null);
  if (months.length === 0) return null;
  const max = Math.max(1, ...months.flatMap(m => [m.inCents, m.outCents]));
  const active = months.find(m => m.key === picked) ?? months[months.length - 1];
  return (
    <div className="mb-5" role="group" aria-label="Movimientos en COP por mes">
      <div className={styles.chart}>
        {months.map(m => (
          <button key={m.key} type="button" className={styles.col} aria-pressed={active.key === m.key}
            aria-label={`${monthLabel(m.key)}: entradas ${formatCents(m.inCents)}, salidas ${formatCents(m.outCents)}`}
            onClick={() => setPicked(m.key)} onMouseEnter={() => setPicked(m.key)} onFocus={() => setPicked(m.key)}>
            <span className={styles.bars}>
              <span className={styles.bar} style={{ height: `${Math.max(3, Math.round((m.inCents / max) * 100))}%` }} />
              <span className={`${styles.bar} ${styles.out}`} style={{ height: `${Math.max(3, Math.round((m.outCents / max) * 100))}%` }} />
            </span>
            <span className="text-[10px] uppercase tracking-wider text-white/45">{monthLabel(m.key)}</span>
          </button>
        ))}
      </div>
      <div className={`${styles.tip} mt-3`} aria-live="polite">
        <p className="text-[10px] uppercase tracking-[.16em] text-white/40">{monthLabel(active.key)} · {active.count} {active.count === 1 ? 'movimiento' : 'movimientos'} COP</p>
        <p className="mt-1 text-sm"><span className={styles.tint}>Entradas {formatCents(active.inCents)}</span> <span className="text-white/40">·</span> <span className="text-white/70">Salidas {formatCents(active.outCents)}</span></p>
      </div>
    </div>
  );
}

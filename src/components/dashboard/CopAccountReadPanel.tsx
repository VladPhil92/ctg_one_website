import type { CopAccountRead } from '@/lib/account/financial-snapshot';
import { formatCents } from '@/lib/format';

export function CopAccountReadPanel({ account }: { account?: CopAccountRead }) {
  if (!account) return null;
  return (
    <div className="mt-4 space-y-3 border-t border-white/10 pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="text-white/65">Saldo reservado</span>
        <span className="text-white/65">No habilitado</span>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer rounded text-white/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          Últimos movimientos confirmados
        </summary>
        {account.recentPosted.length === 0 ? (
          <p className="mt-2 text-xs text-white/60">No hay movimientos contabilizados.</p>
        ) : (
          <ul className="mt-2 divide-y divide-white/10">
            {account.recentPosted.map(item => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <div className="min-w-0">
                  <p>{item.direction === 'credit' ? 'Abono' : 'Cargo'}</p>
                  <time className="text-white/60" dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</time>
                </div>
                <span className="shrink-0 tabular-nums">{item.direction === 'credit' ? '+' : '−'}{formatCents(item.amountCents, 'COP')}</span>
              </li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}

import type { WalletOverviewActivityItem } from './domain';

export interface ActivityMonth {
  key: string; // YYYY-MM (America/Bogota)
  inCents: number;
  outCents: number;
  count: number;
}

const monthKey = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit' }).formatToParts(d);
  const y = parts.find(p => p.type === 'year')?.value;
  const m = parts.find(p => p.type === 'month')?.value;
  return y && m ? `${y}-${m}` : null;
};

/** Solo presentación: suma enteros en centavos COP por mes; ignora rieles/monedas no fiat. Máx. `limit` meses recientes. */
export function summarizeActivityByMonth(items: WalletOverviewActivityItem[], limit = 6): ActivityMonth[] {
  const map = new Map<string, ActivityMonth>();
  for (const item of items) {
    if (item.currency !== 'COP' || item.amountCents === null || !Number.isSafeInteger(item.amountCents)
      || (item.source === 'wallet_intent' && item.rail === 'polygon')) continue;
    const key = monthKey(item.occurredAt);
    if (!key) continue;
    const row = map.get(key) ?? { key, inCents: 0, outCents: 0, count: 0 };
    if (item.direction === 'debit') row.outCents += Math.abs(item.amountCents);
    else row.inCents += Math.abs(item.amountCents);
    row.count += 1;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-limit);
}

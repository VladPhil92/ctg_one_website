import type { Transaction } from '@/types/domain';
import type { InvestorHistoryItem } from '@/hooks/useInvestorHistory';

export type ActivityCategory = 'wallet' | 'investment';
export type ActivityFilter = 'all' | ActivityCategory;
export type ActivityItem = {
  id: string;
  category: ActivityCategory;
  title: string;
  detail: string;
  amount: number;
  currency: string;
  date: string;
  status: 'pending' | 'approved' | 'rejected' | 'recorded';
};

const transactionLabels = {
  deposit: 'Recarga',
  purchase: 'Compra',
  adjustment: 'Ajuste',
} as const;

export function buildAccountActivity(input: {
  transactions: Transaction[];
  payments: InvestorHistoryItem[];
  investments: InvestorHistoryItem[];
  walletCurrency: string;
}): ActivityItem[] {
  const items = new Map<string, ActivityItem>();
  for (const payment of input.payments) {
    const isDeposit = payment.id.startsWith('deposit-');
    items.set(payment.id, {
      id: payment.id, category: isDeposit ? 'wallet' : 'investment',
      title: payment.title, detail: payment.detail, amount: payment.amount,
      currency: isDeposit ? input.walletCurrency : 'COP',
      date: payment.date, status: 'recorded',
    });
  }
  for (const investment of input.investments) {
    const id = 'allocation-' + investment.id;
    items.set(id, {
      id, category: 'investment', title: investment.title, detail: investment.detail,
      amount: investment.amount, currency: 'COP', date: investment.date, status: 'recorded',
    });
  }
  for (const transaction of input.transactions) {
    // Approved deposits also appear in investor history. Keep a single row.
    const id = transaction.type === 'deposit' ? 'deposit-' + transaction.id : 'transaction-' + transaction.id;
    items.set(id, {
      id, category: 'wallet', title: transactionLabels[transaction.type] ?? 'Movimiento',
      detail: 'Movimiento de tu cuenta operativa', amount: transaction.amount_cents,
      currency: input.walletCurrency, date: transaction.created_at, status: transaction.status,
    });
  }
  return [...items.values()].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export function filterAccountActivity(items: ActivityItem[], filter: ActivityFilter): ActivityItem[] {
  return filter === 'all' ? items : items.filter(item => item.category === filter);
}

export type ActivityStatusFilter = 'all' | ActivityItem['status'];

export function searchAccountActivity(items: ActivityItem[], query: string, status: ActivityStatusFilter): ActivityItem[] {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-CO').trim();
  const term = normalize(query);
  return items.filter(item => (status === 'all' || item.status === status) &&
    (!term || normalize([item.title, item.detail, item.currency].join(' ')).includes(term)));
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export type InvestorHistoryItem = {
  id: string;
  title: string;
  detail: string;
  amount: number;
  date: string;
};

type HistoryState = {
  payments: InvestorHistoryItem[];
  investments: InvestorHistoryItem[];
  paymentError: boolean;
  investmentError: boolean;
  loading: boolean;
  hasMore: boolean;
};

const initial: HistoryState = {
  payments: [], investments: [], paymentError: false, investmentError: false, loading: true, hasMore: false,
};

export function useInvestorHistory(limit = 5) {
  const { userId } = useAuth();
  const [state, setState] = useState<HistoryState>(initial);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(value => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    if (!userId || !isSupabaseConfigured) {
      setState({ ...initial, loading: false, paymentError: true, investmentError: true });
      return;
    }
    setState({ ...initial });
    const client = createClient();
    async function load() {
      try {
        const [credits, deposits, allocations] = await Promise.all([
          client.from('investment_ledger_entries').select('id,amount_cents,created_at,lot_id')
            .eq('participant_user_id', userId!).eq('entry_type', 'SETTLEMENT_CREDIT')
            .gt('amount_cents', 0).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit + 1),
          client.from('transactions').select('id,amount_cents,created_at')
            .eq('user_id', userId!).eq('type', 'deposit').eq('status', 'approved')
            .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit + 1),
          client.from('investment_funding_allocations')
            .select('id,capital_committed_cents,created_at,lot_id,is_ctg_internal,lot:investment_production_lots(code,beer_style)')
            .eq('participant_user_id', userId!).eq('is_ctg_internal', false)
            .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit + 1),
        ]);
        if (cancelled) return;
        const payments: InvestorHistoryItem[] = [
          ...(credits.data ?? []).map(row => ({
            id: `credit-${row.id}`, title: 'Liquidación de inversión', detail: 'Abono al saldo de inversión',
            amount: Number(row.amount_cents), date: row.created_at,
          })),
          ...(deposits.data ?? []).map(row => ({
            id: `deposit-${row.id}`, title: 'Recarga aprobada', detail: 'Ingreso a tu cuenta',
            amount: Number(row.amount_cents), date: row.created_at,
          })),
        ].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
        const investments = (allocations.data ?? []).map(row => {
          const lot = row.lot as unknown as { code?: string; beer_style?: string } | null;
          return {
            id: row.id, title: lot?.beer_style ? `CTG Craft Beer · ${lot.beer_style}` : 'Participación en lote',
            detail: lot?.code ?? 'Participación asignada', amount: Number(row.capital_committed_cents), date: row.created_at,
          };
        });
        setState({
          payments: payments.slice(0, limit), investments: investments.slice(0, limit),
          paymentError: Boolean(credits.error || deposits.error), investmentError: Boolean(allocations.error),
          loading: false,
          hasMore: payments.length > limit || investments.length > limit,
        });
      } catch {
        if (!cancelled) setState({ ...initial, loading: false, paymentError: true, investmentError: true });
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [userId, limit, attempt]);

  return { ...state, refresh };
}

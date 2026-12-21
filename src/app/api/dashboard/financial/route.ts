import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { readPisaoPortfolio } from '@/lib/account/pisao-portfolio-server';
import { WALLET_V2_BALANCE_AUTHORITY } from '@/lib/wallet/domain';
import {
  buildCopAccountRead, mergeFinancialActivity, safeNonnegativeCents, sumCommittedCapital,
  type DashboardFinancialActivity, type DashboardFinancialSnapshot,
} from '@/lib/account/financial-snapshot';

const PAGE_SIZE = 500;
const MAX_ALLOCATIONS = 10_000;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth) return json({ error: 'UNAUTHENTICATED' }, 401);
    const { supabase, user } = auth;
    const userId = user.id;

    // All reads run with the authenticated user's RLS context.
    async function allocations() {
      const rows: Array<{ id: string; capital_committed_cents: number | string; created_at: string; lot: unknown }> = [];
      let expected: number | null = null;
      for (let offset = 0; offset < MAX_ALLOCATIONS; offset += PAGE_SIZE) {
        const result = await supabase.from('investment_funding_allocations')
          .select('id,capital_committed_cents,created_at,lot:investment_production_lots(code,beer_style)', { count: 'exact' })
          .eq('participant_user_id', userId).eq('is_ctg_internal', false)
          .order('created_at', { ascending: false }).order('id', { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1);
        if (result.error || result.count === null || result.count > MAX_ALLOCATIONS ||
            (expected !== null && result.count !== expected)) return null;
        expected = result.count;
        rows.push(...(result.data ?? []));
        if (rows.length >= expected) return rows.length === expected ? rows : null;
        if (!result.data?.length) return null;
      }
      return null;
    }

    const [wallet, allocationRows, ledger, credits, financing] = await Promise.all([
      supabase.from('wallet_balance_compatibility_v2')
        .select('user_id,currency,available_balance_cents,balance_authority,journal_posting_enabled')
        .eq('user_id', userId).maybeSingle(),
      allocations(),
      supabase.from('wallet_ledger_activity_v2')
        .select('id,user_id,event_type,status,currency,amount_cents,direction,occurred_at')
        .eq('user_id', userId).eq('status', 'posted').eq('currency', 'COP')
        .order('occurred_at', { ascending: false }).order('id', { ascending: false }).limit(5),
      supabase.from('investment_ledger_entries')
        .select('id,participant_user_id,amount_cents,created_at')
        .eq('participant_user_id', userId).eq('entry_type', 'SETTLEMENT_CREDIT')
        .gt('amount_cents', 0).order('created_at', { ascending: false })
        .order('id', { ascending: false }).limit(5),
      readPisaoPortfolio(userId),
    ]);

    const snapshot: DashboardFinancialSnapshot = {
      version: 'dashboard-financial-v1', ownerId: userId, asOf: new Date().toISOString(),
      wallet: { state: 'error' }, investment: { state: 'error' }, activity: { state: 'error' },
      privateFinancing: financing ? { state: 'ready', data: financing.portfolio } : { state: 'error' },
    };
    if (!wallet.error) {
      const row = wallet.data;
      const cents = row ? safeNonnegativeCents(row.available_balance_cents) : null;
      if (!row) snapshot.wallet = { state: 'ready', data: null };
      else if (row.user_id === userId && row.balance_authority === WALLET_V2_BALANCE_AUTHORITY &&
          row.journal_posting_enabled === true && /^[A-Z]{3}$/.test(row.currency) && cents !== null) {
        snapshot.wallet = { state: 'ready', data: { currency: row.currency, availableCents: cents } };
      }
    }
    if (snapshot.wallet.state === 'ready' && snapshot.wallet.data?.currency === 'COP' && !ledger.error) {
      const copAccount = buildCopAccountRead({ ownerId: userId, asOf: snapshot.asOf, availableCents: snapshot.wallet.data.availableCents }, ledger.data ?? []);
      if (copAccount) snapshot.copAccount = copAccount;
    }
    const committed = allocationRows ? sumCommittedCapital(allocationRows.map(row => row.capital_committed_cents)) : null;
    if (allocationRows && committed !== null) {
      snapshot.investment = { state: 'ready', data: { committedCents: committed, allocationCount: allocationRows.length } };
    }

    if (!ledger.error && !credits.error && allocationRows && committed !== null) {
      const items: DashboardFinancialActivity[] = [];
      let valid = true;
      const add = (item: DashboardFinancialActivity | null) => {
        if (!item || !Number.isFinite(Date.parse(item.date))) valid = false;
        else items.push(item);
      };
      for (const row of ledger.data ?? []) {
        const cents = safeNonnegativeCents(row.amount_cents);
        if (row.user_id !== userId || cents === null || !/^[A-Z]{3}$/.test(row.currency) ||
            (row.direction !== 'credit' && row.direction !== 'debit') || row.status !== 'posted') { valid = false; continue; }
        add({ id: 'wallet-' + row.id, category: 'wallet', title: 'Movimiento de Wallet',
          amountCents: cents, direction: row.direction, currency: row.currency, date: row.occurred_at });
      }
      for (const row of credits.data ?? []) {
        const cents = safeNonnegativeCents(row.amount_cents);
        if (row.participant_user_id !== userId || cents === null) { valid = false; continue; }
        add({ id: 'credit-' + row.id, category: 'investment', title: 'Liquidación de inversión',
          amountCents: cents, direction: 'credit', currency: 'COP', date: row.created_at });
      }
      for (const row of allocationRows.slice(0, 5)) {
        const cents = safeNonnegativeCents(row.capital_committed_cents);
        if (cents === null) { valid = false; continue; }
        const lot = row.lot as { code?: string; beer_style?: string } | null;
        add({ id: 'allocation-' + row.id, category: 'investment', title: lot?.beer_style ? 'CTG Craft Beer · ' + lot.beer_style : 'Participación en lote',
          amountCents: cents, direction: 'neutral', currency: 'COP', date: row.created_at });
      }
      if (valid && financing) snapshot.activity = { state: 'ready', data: mergeFinancialActivity([...items, ...financing.activity]) };
    }
    return json(snapshot);
  } catch {
    return json({ error: 'UNAVAILABLE' }, 503);
  }
}

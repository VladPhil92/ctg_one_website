import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { readPisaoPortfolio } from '@/lib/account/pisao-portfolio-server';
import { buildFinancialHistory, FINANCIAL_HISTORY_LIMIT } from '@/lib/account/financial-snapshot';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth) return json({ error: 'UNAUTHENTICATED' }, 401);
    const { supabase, user } = auth;
    const userId = user.id;
    const limit = FINANCIAL_HISTORY_LIMIT + 1;
    const [ledger, credits, allocations, financing] = await Promise.all([
      supabase.from('wallet_ledger_activity_v2').select('id,user_id,status,currency,amount_cents,direction,occurred_at')
        .eq('user_id', userId).eq('status', 'posted').order('occurred_at', { ascending: false }).order('id', { ascending: false }).limit(limit),
      supabase.from('investment_ledger_entries').select('id,participant_user_id,entry_type,amount_cents,created_at')
        .eq('participant_user_id', userId).eq('entry_type', 'SETTLEMENT_CREDIT').gt('amount_cents', 0)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit),
      supabase.from('investment_funding_allocations').select('id,participant_user_id,is_ctg_internal,capital_committed_cents,created_at,lot:investment_production_lots(beer_style)')
        .eq('participant_user_id', userId).eq('is_ctg_internal', false)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit),
      readPisaoPortfolio(userId),
    ]);
    if (ledger.error || credits.error || allocations.error || !ledger.data || !credits.data || !allocations.data || !financing) return json({ error: 'UNAVAILABLE' }, 503);
    const history = buildFinancialHistory({ ledger: ledger.data, credits: credits.data, allocations: allocations.data, privateFinancing: financing.activity }, userId, new Date().toISOString());
    return history ? json(history) : json({ error: 'UNAVAILABLE' }, 503);
  } catch {
    return json({ error: 'UNAVAILABLE' }, 503);
  }
}

import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { buildPortfolio, buildPortfolioTracking, type PortfolioSettlement, type PortfolioTrackingAllocation, type PortfolioSnapshot } from '@/lib/account/portfolio';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});
const PAGE_SIZE = 500;
const MAX_ROWS = 10_000;

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const asOf = new Date().toISOString();
    const rows: PortfolioTrackingAllocation[] = [];
    let expected: number | null = null;
    for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
      const result = await auth.supabase.from('investment_funding_allocations')
        .select('id,participant_user_id,is_ctg_internal,lot_id,capital_committed_cents,created_at,lot:investment_production_lots(code,beer_style)', { count: 'exact' })
        .eq('participant_user_id', auth.user.id).eq('is_ctg_internal', false).lte('created_at', asOf)
        .order('id', { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
      if (result.error || result.count === null || result.count > MAX_ROWS ||
          (expected !== null && result.count !== expected)) return json({ error: 'UNAVAILABLE' }, 503);
      expected = result.count;
      rows.push(...((result.data ?? []) as unknown as PortfolioTrackingAllocation[]));
      if (rows.length === expected) {
        const businesses = buildPortfolio(rows, auth.user.id);
        if (!businesses) return json({ error: 'UNAVAILABLE' }, 503);
        let tracking: PortfolioSnapshot['tracking'] = { state: 'error' };
        // Preserve the verified capital view if settlement reads cannot be confirmed.
        try {
          const credits: PortfolioSettlement[] = [];
          let expectedCredits: number | null = null;
          for (let creditOffset = 0; creditOffset < MAX_ROWS; creditOffset += PAGE_SIZE) {
            const result = await auth.supabase.from('investment_ledger_entries')
              .select('id,participant_user_id,lot_id,allocation_id,entry_type,amount_cents,created_at', { count: 'exact' })
              .eq('participant_user_id', auth.user.id).eq('entry_type', 'SETTLEMENT_CREDIT').gt('amount_cents', 0)
              .lte('created_at', asOf).order('id', { ascending: true }).range(creditOffset, creditOffset + PAGE_SIZE - 1);
            if (result.error || result.count === null || result.count > MAX_ROWS ||
                (expectedCredits !== null && result.count !== expectedCredits)) break;
            expectedCredits = result.count;
            credits.push(...((result.data ?? []) as PortfolioSettlement[]));
            if (credits.length === expectedCredits) {
              const groups = buildPortfolioTracking(rows, credits, auth.user.id, asOf);
              if (groups) tracking = { state: 'ready', groups };
              break;
            }
            if (!result.data?.length || credits.length > expectedCredits) break;
          }
        } catch { /* An unavailable tracking source must not hide verified capital. */ }
        return json({ ownerId: auth.user.id, asOf, businesses, tracking });
      }
      if (!result.data?.length || rows.length > expected) return json({ error: 'UNAVAILABLE' }, 503);
    }
    return json({ error: 'UNAVAILABLE' }, 503);
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

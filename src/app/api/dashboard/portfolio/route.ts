import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { buildPortfolio, type PortfolioAllocation } from '@/lib/account/portfolio';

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
    const rows: PortfolioAllocation[] = [];
    let expected: number | null = null;
    for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
      const result = await auth.supabase.from('investment_funding_allocations')
        .select('id,participant_user_id,is_ctg_internal,lot_id,capital_committed_cents,lot:investment_production_lots(code,beer_style)', { count: 'exact' })
        .eq('participant_user_id', auth.user.id).eq('is_ctg_internal', false)
        .order('id', { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
      if (result.error || result.count === null || result.count > MAX_ROWS ||
          (expected !== null && result.count !== expected)) return json({ error: 'UNAVAILABLE' }, 503);
      expected = result.count;
      rows.push(...((result.data ?? []) as unknown as PortfolioAllocation[]));
      if (rows.length === expected) {
        const businesses = buildPortfolio(rows, auth.user.id);
        return businesses ? json({ ownerId: auth.user.id, asOf: new Date().toISOString(), businesses })
          : json({ error: 'UNAVAILABLE' }, 503);
      }
      if (!result.data?.length || rows.length > expected) return json({ error: 'UNAVAILABLE' }, 503);
    }
    return json({ error: 'UNAVAILABLE' }, 503);
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

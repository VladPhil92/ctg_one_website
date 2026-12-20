import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { buildTopupClaims, buildTopupPendingSummary, PENDING_SUMMARY_LIMIT, type TopupClaimRow } from '@/lib/account/topup-claims';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

// Read-only. Uses the caller's session so RLS scopes rows to their own claims; proof paths,
// hashes and reviewer identities are deliberately never selected.
export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth) return json({ error: 'UNAUTHENTICATED' }, 401);
    const { supabase, user } = auth;
    if (new URL(request.url).searchParams.get('view') === 'summary') {
      const result = await supabase.from('wallet_topup_claims')
        .select('id,user_id,state,amount_cents')
        .eq('user_id', user.id).in('state', ['submitted', 'verified'])
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .limit(PENDING_SUMMARY_LIMIT + 1);
      if (result.error || !Array.isArray(result.data)) return json({ error: 'UNAVAILABLE' }, 503);
      const summary = buildTopupPendingSummary(result.data, user.id);
      return summary ? json(summary) : json({ error: 'UNAVAILABLE' }, 503);
    }
    const result = await supabase.from('wallet_topup_claims')
      .select('id,user_id,rail,amount_cents,external_reference,state,rejection_reason,created_at,verified_at,reconciled_at,rejected_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }).order('id', { ascending: false })
      .limit(20);
    if (result.error) return json({ error: 'UNAVAILABLE' }, 503);
    const view = buildTopupClaims((result.data ?? []) as TopupClaimRow[], user.id);
    if (!view) return json({ error: 'UNAVAILABLE' }, 503);
    return json(view);
  } catch {
    return json({ error: 'UNAVAILABLE' }, 503);
  }
}

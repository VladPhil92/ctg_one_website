import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import type { SecuritySummary } from '@/lib/account/security-summary';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const [profile, assurance, factors] = await Promise.all([
      auth.supabase.from('profiles').select('kyc_status').eq('id', auth.user.id).maybeSingle(),
      auth.getAuthenticatorAssuranceLevel(),
      auth.supabase.auth.mfa.listFactors(),
    ]);
    const identity = profile.data?.kyc_status;
    const summary: SecuritySummary = {
      ownerId: auth.user.id,
      identity: !profile.error && ['verified', 'pending', 'rejected', 'not_submitted'].includes(identity)
        ? identity : 'unknown',
      mfa: factors.error || !factors.data ? 'unknown'
        : factors.data.totp.some(factor => factor.status === 'verified') ? 'enabled' : 'not_enabled',
      session: assurance.error || !assurance.data ? 'unknown'
        : assurance.data.currentLevel === 'aal2' ? 'aal2'
        : assurance.data.currentLevel === 'aal1' ? 'aal1' : 'unknown',
    };
    return json(summary);
  } catch {
    return json({ error: 'UNAVAILABLE' }, 503);
  }
}

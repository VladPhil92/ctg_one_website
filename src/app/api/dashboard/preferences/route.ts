import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { isDashboardPreferences, readDashboardPreferences } from '@/lib/account/dashboard-preferences';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    return json({ ownerId: auth.user.id, preferences: readDashboardPreferences(auth.user.user_metadata) });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'INVALID_REQUEST' }, 415);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const preferences: unknown = await request.json().catch(() => null);
    if (!isDashboardPreferences(preferences)) return json({ error: 'INVALID_PREFERENCES' }, 400);
    // Only presentation settings are stored here. This metadata is never used
    // for roles, identity verification or financial authorization.
    const { data, error } = await auth.supabase.auth.updateUser({ data: { dashboard_preferences: preferences } });
    if (error || data.user?.id !== auth.user.id) return json({ error: 'UNAVAILABLE' }, 503);
    return json({ ownerId: auth.user.id, preferences: readDashboardPreferences(data.user.user_metadata) });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

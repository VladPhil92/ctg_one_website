import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { isDashboardPreferences, readDashboardPreferences } from '@/lib/account/dashboard-preferences';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' },
});

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    return json({ ownerId: auth.user.id, ...readDashboardPreferences(auth.user.user_metadata) });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const body: unknown = await request.json().catch(() => null);
    if (!isDashboardPreferences(body)) return json({ error: 'INVALID_PREFERENCES' }, 400);
    const { data, error } = await auth.supabase.auth.updateUser({ data: { dashboard_preferences_v1: body } });
    if (error || data.user?.id !== auth.user.id) return json({ error: 'UNAVAILABLE' }, 503);
    return json({ ownerId: auth.user.id, ...readDashboardPreferences(data.user.user_metadata) });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

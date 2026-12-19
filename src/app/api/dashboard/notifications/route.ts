import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' },
});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const { data, error } = await auth.supabase.rpc('dashboard_notification_inbox');
    if (error || !data) return json({ error: 'UNAVAILABLE' }, 503);
    return json({ ownerId: auth.user.id, ...data });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const body = await request.json().catch(() => null);
    if (!body || typeof body.id !== 'string' || !uuid.test(body.id)) return json({ error: 'INVALID_ID' }, 400);
    const { data, error } = await auth.supabase.rpc('dashboard_notification_mark_read', { p_id: body.id });
    if (error) return json({ error: 'UNAVAILABLE' }, 503);
    if (!data) return json({ error: 'NOT_FOUND' }, 404);
    return json({ ok: true });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { parseSeenThrough } from '@/lib/account/activity-center';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

// Estado "leído" del centro de actividad entre dispositivos (migración 0193). El usuario sale de la sesión,
// nunca del cuerpo; la base de datos solo avanza la marca y la limita a "ahora". Si la migración aún no está
// aplicada responde 503 y el cliente conserva su marca local ("visto" en este navegador).
export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const { data, error } = await auth.supabase.rpc('my_activity_center_seen');
    if (error) return json({ error: 'UNAVAILABLE' }, 503);
    return json({ ownerId: auth.user.id, seenThrough: parseSeenThrough(data) });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const body = await request.json().catch(() => null) as { seenThrough?: unknown } | null;
    const seenThrough = parseSeenThrough(body?.seenThrough);
    if (!seenThrough) return json({ error: 'INVALID_SEEN_THROUGH' }, 400);
    const { data, error } = await auth.supabase.rpc('mark_activity_center_seen', { p_seen_through: seenThrough });
    if (error) return json({ error: 'UNAVAILABLE' }, 503);
    return json({ ownerId: auth.user.id, seenThrough: parseSeenThrough(data) });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { readStatusNotices } from '@/lib/investment/status-notices-server';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

// Solo lectura. Toda consulta se limita al usuario autenticado; no escribe ni envía correos.
export async function GET(request: Request) {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const notices = await readStatusNotices(auth.user.id);
    if (!notices) return json({ error: 'UNAVAILABLE' }, 503);
    return json({ ownerId: auth.user.id, notices });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

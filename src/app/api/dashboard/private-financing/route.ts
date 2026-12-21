import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { readPisaoPortfolio } from '@/lib/account/pisao-portfolio-server';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' } });
export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const value = await readPisaoPortfolio(auth.user.id);
    return value ? json(value.portfolio) : json({ error: 'UNAVAILABLE' }, 503);
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

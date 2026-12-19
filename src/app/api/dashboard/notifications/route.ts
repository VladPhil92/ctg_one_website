import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});
const uuid = (value: unknown): value is string => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const PAGE_SIZE = 30;

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth) return json({ error: 'UNAUTHENTICATED' }, 401);
    const raw = new URL(request.url).searchParams.get('page') ?? '0';
    if (!/^\d{1,4}$/.test(raw)) return json({ error: 'INVALID_PAGE' }, 400);
    const page = Number(raw);
    const { supabase, user } = auth;
    const [items, unread] = await Promise.all([
      supabase.from('dashboard_notification_inbox').select('id,order_id,kind,created_at,read_at')
        .eq('user_id', user.id).order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE),
      supabase.from('dashboard_notification_inbox').select('id', { count: 'exact', head: true })
        .eq('user_id', user.id).is('read_at', null),
    ]);
    if (items.error || unread.error || unread.count === null) return json({ error: 'UNAVAILABLE' }, 503);
    const rows = items.data ?? [];
    return json({ ownerId: user.id, items: rows.slice(0, PAGE_SIZE), unread: unread.count,
      nextPage: rows.length > PAGE_SIZE ? page + 1 : null });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'INVALID_REQUEST' }, 415);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth) return json({ error: 'UNAUTHENTICATED' }, 401);
    if (auth.transport === 'cookie' && request.headers.get('sec-fetch-site') !== 'same-origin') {
      return json({ error: 'FORBIDDEN' }, 403);
    }
    const body = await request.json().catch(() => null);
    if (!body || !((body.all === true && body.id === undefined) ||
        (uuid(body.id) && body.all === undefined))) return json({ error: 'INVALID_REQUEST' }, 400);
    let update = auth.supabase.from('dashboard_notification_inbox')
      .update({ read_at: new Date().toISOString() }).eq('user_id', auth.user.id).is('read_at', null);
    if (body.all !== true) update = update.eq('id', body.id);
    const { error } = await update;
    if (error) return json({ error: 'UNAVAILABLE' }, 503);
    return json({ ownerId: auth.user.id });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function handle(request: Request, operation: 'read' | 'join' | 'leave') {
  if (!isSupabaseConfigured) return reply({ error: 'UNAVAILABLE' }, 503);
  // Browser mutations require a custom header (no cross-origin form submissions).
  // This endpoint deliberately has no cross-origin CORS permission.
  if (operation !== 'read' && (request.headers.get('X-CTG-Waitlist') !== '1' || request.headers.get('sec-fetch-site') === 'cross-site')) {
    return reply({ error: 'FORBIDDEN' }, 403);
  }

  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth) return reply({ error: 'UNAUTHENTICATED' }, 401);
    const { supabase, user } = auth;
    const table = supabase.from('wallet_card_waitlist');
    if (operation === 'join') {
      const { error } = await table.insert({ user_id: user.id });
      // The user_id primary key makes subsequent joins idempotent.
      if (error && error.code !== '23505') return reply({ error: 'UNAVAILABLE' }, 503);
      return reply({ joined: true });
    }
    if (operation === 'leave') {
      const { error } = await table.delete().eq('user_id', user.id);
      if (error) return reply({ error: 'UNAVAILABLE' }, 503);
      return reply({ joined: false });
    }
    const { data, error } = await table.select('user_id').eq('user_id', user.id).maybeSingle();
    if (error) return reply({ error: 'UNAVAILABLE' }, 503);
    return reply({ joined: Boolean(data) });
  } catch {
    return reply({ error: 'UNAVAILABLE' }, 503);
  }
}

export function GET(request: Request) { return handle(request, 'read'); }
export function POST(request: Request) { return handle(request, 'join'); }
export function DELETE(request: Request) { return handle(request, 'leave'); }

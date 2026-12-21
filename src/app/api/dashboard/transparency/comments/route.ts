import { NextResponse } from 'next/server';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { authorLabel, cleanText, isUuid, MAX_COMMENTS_PER_DAY } from '@/lib/transparency/model';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
});

// El comentario siempre nace PENDING: solo un superadmin lo hace visible para otros.
export async function POST(request: Request) {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const origin = request.headers.get('origin');
    if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: 'FORBIDDEN_ORIGIN' }, 403);
    const input = await request.json().catch(() => null) as { updateId?: unknown; body?: unknown } | null;
    const body = cleanText(input?.body, 2, 500);
    if (!input || !isUuid(input.updateId) || !body) return json({ error: 'INVALID_INPUT' }, 400);
    const admin = createAdminClient();
    const [update, recent, profile] = await Promise.all([
      admin.from('project_updates').select('id').eq('id', input.updateId).eq('status', 'PUBLISHED').maybeSingle(),
      admin.from('project_update_comments').select('id', { count: 'exact', head: true })
        .eq('user_id', auth.user.id).gte('created_at', new Date(Date.now() - 86_400_000).toISOString()),
      admin.from('profiles').select('full_name').eq('id', auth.user.id).maybeSingle(),
    ]);
    if (update.error || recent.error || profile.error) return json({ error: 'UNAVAILABLE' }, 503);
    if (!update.data) return json({ error: 'NOT_FOUND' }, 404);
    if ((recent.count ?? 0) >= MAX_COMMENTS_PER_DAY) return json({ error: 'RATE_LIMITED' }, 429);
    const { error } = await admin.from('project_update_comments').insert({
      update_id: input.updateId, user_id: auth.user.id, author_label: authorLabel(profile.data?.full_name), body, status: 'PENDING',
    });
    if (error) return json({ error: 'UNAVAILABLE' }, 503);
    return json({ ok: true, status: 'PENDING' }, 201);
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

import { NextResponse } from 'next/server';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { offeringLabel, type PublicMetric, type PublicUpdate, type UpdateKind } from '@/lib/transparency/model';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

// Solo lectura: actualizaciones publicadas, comentarios aprobados (más los pendientes propios) y métricas publicadas.
export async function GET(request: Request) {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const admin = createAdminClient();
    const [updates, metrics] = await Promise.all([
      admin.from('project_updates').select('id, offering_id, kind, title, body, published_at')
        .eq('status', 'PUBLISHED').order('published_at', { ascending: false }).limit(50),
      admin.from('project_impact_metrics').select('id, offering_id, label, value, unit, as_of')
        .eq('status', 'PUBLISHED').order('offering_id').order('label').limit(200),
    ]);
    if (updates.error || metrics.error) return json({ error: 'UNAVAILABLE' }, 503);
    const ids = (updates.data ?? []).map(u => u.id);
    const comments = ids.length
      ? await admin.from('project_update_comments').select('id, update_id, user_id, author_label, body, status, created_at')
          .in('update_id', ids).in('status', ['APPROVED', 'PENDING']).order('created_at').limit(1000)
      : { data: [], error: null };
    if (comments.error) return json({ error: 'UNAVAILABLE' }, 503);
    const visible = (comments.data ?? []).filter(c => c.status === 'APPROVED' || c.user_id === auth.user.id);
    const result: PublicUpdate[] = (updates.data ?? []).map(u => ({
      id: u.id, offeringId: u.offering_id, offeringLabel: offeringLabel(u.offering_id), kind: u.kind as UpdateKind,
      title: u.title, body: u.body, publishedAt: u.published_at,
      comments: visible.filter(c => c.update_id === u.id).map(c => ({
        id: c.id, author: c.author_label, body: c.body, createdAt: c.created_at, mine: c.user_id === auth.user.id, pending: c.status === 'PENDING',
      })),
    }));
    const impact: PublicMetric[] = (metrics.data ?? []).map(m => ({
      id: m.id, offeringId: m.offering_id, offeringLabel: offeringLabel(m.offering_id), label: m.label,
      value: Number(m.value), unit: m.unit, asOf: m.as_of,
    }));
    return json({ ownerId: auth.user.id, updates: result, metrics: impact });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

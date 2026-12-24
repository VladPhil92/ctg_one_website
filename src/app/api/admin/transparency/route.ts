import { NextResponse } from 'next/server';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { cleanText, COMMENT_STATUS, isOneOf, isUuid, OFFERING_IDS, UPDATE_KINDS, VISIBILITY } from '@/lib/transparency/model';
import { sameOrigin } from '@/lib/auth/account-security';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const [updates, comments, metrics] = await Promise.all([
    ctx.admin.from('project_updates').select('id, offering_id, kind, title, body, status, published_at, created_at').order('created_at', { ascending: false }).limit(100),
    ctx.admin.from('project_update_comments').select('id, update_id, author_label, body, status, created_at').eq('status', 'PENDING').order('created_at').limit(100),
    ctx.admin.from('project_impact_metrics').select('id, offering_id, label, value, unit, as_of, status').order('created_at', { ascending: false }).limit(200),
  ]);
  if (updates.error || comments.error || metrics.error) return json({ error: 'READ_FAILED' }, 503);
  return json({ updates: updates.data, pendingComments: comments.data, metrics: metrics.data });
}

type Body = Record<string, unknown>;

export async function POST(request: Request) {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  if (!sameOrigin(request)) return json({ error: 'FORBIDDEN_ORIGIN' }, 403);
  const b = await request.json().catch(() => null) as Body | null;
  if (!b || typeof b.action !== 'string') return json({ error: 'INVALID_INPUT' }, 400);
  const now = new Date().toISOString();
  const audit = (action: string, table: string, id: string, details: Body) =>
    ctx.admin.from('admin_audit_log').insert({ admin_id: ctx.userId, action, target_table: table, target_id: id, details });

  if (b.action === 'create_update') {
    const title = cleanText(b.title, 3, 140), body = cleanText(b.body, 10, 4000);
    if (!title || !body || !OFFERING_IDS.includes(String(b.offeringId)) || !isOneOf(UPDATE_KINDS, b.kind)) return json({ error: 'INVALID_INPUT' }, 400);
    const status = b.publish === true ? 'PUBLISHED' : 'DRAFT';
    const { data, error } = await ctx.admin.from('project_updates').insert({
      offering_id: b.offeringId, kind: b.kind, title, body, status, published_at: status === 'PUBLISHED' ? now : null, created_by: ctx.userId,
    }).select('id').single();
    if (error || !data) return json({ error: 'WRITE_FAILED' }, 503);
    await audit('create_project_update', 'project_updates', data.id, { status, offering_id: b.offeringId });
    return json({ ok: true, id: data.id }, 201);
  }
  if (b.action === 'edit_update') {
    const title = cleanText(b.title, 3, 140), body = cleanText(b.body, 10, 4000);
    if (!isUuid(b.id) || !title || !body || !isOneOf(UPDATE_KINDS, b.kind)) return json({ error: 'INVALID_INPUT' }, 400);
    // El proyecto, el estado y la fecha de publicación no cambian al editar; solo el texto y el tipo.
    const { data, error } = await ctx.admin.from('project_updates').update({ title, body, kind: b.kind }).eq('id', b.id).select('id').maybeSingle();
    if (error) return json({ error: 'WRITE_FAILED' }, 503);
    if (!data) return json({ error: 'NOT_FOUND' }, 404);
    await audit('edit_project_update', 'project_updates', b.id, { fields: ['title', 'body', 'kind'] });
    return json({ ok: true });
  }
  if (b.action === 'edit_metric') {
    const label = cleanText(b.label, 3, 80), unit = typeof b.unit === 'string' ? b.unit.trim().slice(0, 24) : '';
    const value = typeof b.value === 'number' ? b.value : NaN;
    const asOf = typeof b.asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.asOf) ? b.asOf : null;
    if (!isUuid(b.id) || !label || !Number.isSafeInteger(value) || value < 0 || !asOf) return json({ error: 'INVALID_INPUT' }, 400);
    const { data, error } = await ctx.admin.from('project_impact_metrics').update({ label, value, unit, as_of: asOf }).eq('id', b.id).select('id').maybeSingle();
    if (error) return json({ error: 'WRITE_FAILED' }, 503);
    if (!data) return json({ error: 'NOT_FOUND' }, 404);
    await audit('edit_project_metric', 'project_impact_metrics', b.id, { label, value, unit, as_of: asOf });
    return json({ ok: true });
  }
  if (b.action === 'set_update_status') {
    if (!isUuid(b.id) || !isOneOf(VISIBILITY, b.status)) return json({ error: 'INVALID_INPUT' }, 400);
    const { error } = await ctx.admin.from('project_updates').update({ status: b.status }).eq('id', b.id);
    if (error) return json({ error: 'WRITE_FAILED' }, 503);
    await audit('set_project_update_status', 'project_updates', b.id, { status: b.status });
    return json({ ok: true });
  }
  if (b.action === 'moderate_comment') {
    if (!isUuid(b.id) || !isOneOf(COMMENT_STATUS, b.status) || b.status === 'PENDING') return json({ error: 'INVALID_INPUT' }, 400);
    const { error } = await ctx.admin.from('project_update_comments')
      .update({ status: b.status, moderated_by: ctx.userId, moderated_at: now }).eq('id', b.id);
    if (error) return json({ error: 'WRITE_FAILED' }, 503);
    await audit('moderate_project_comment', 'project_update_comments', b.id, { status: b.status });
    return json({ ok: true });
  }
  if (b.action === 'create_metric') {
    const label = cleanText(b.label, 3, 80), unit = typeof b.unit === 'string' ? b.unit.trim().slice(0, 24) : '';
    const value = typeof b.value === 'number' ? b.value : NaN;
    const asOf = typeof b.asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.asOf) ? b.asOf : null;
    if (!label || !Number.isSafeInteger(value) || value < 0 || !asOf || !OFFERING_IDS.includes(String(b.offeringId))) return json({ error: 'INVALID_INPUT' }, 400);
    const status = b.publish === true ? 'PUBLISHED' : 'DRAFT';
    const { data, error } = await ctx.admin.from('project_impact_metrics').insert({
      offering_id: b.offeringId, label, value, unit, as_of: asOf, status, created_by: ctx.userId,
    }).select('id').single();
    if (error || !data) return json({ error: 'WRITE_FAILED' }, 503);
    await audit('create_project_metric', 'project_impact_metrics', data.id, { status, offering_id: b.offeringId, label, value });
    return json({ ok: true, id: data.id }, 201);
  }
  if (b.action === 'set_metric_status') {
    if (!isUuid(b.id) || !isOneOf(VISIBILITY, b.status)) return json({ error: 'INVALID_INPUT' }, 400);
    const { error } = await ctx.admin.from('project_impact_metrics').update({ status: b.status }).eq('id', b.id);
    if (error) return json({ error: 'WRITE_FAILED' }, 503);
    await audit('set_project_metric_status', 'project_impact_metrics', b.id, { status: b.status });
    return json({ ok: true });
  }
  return json({ error: 'UNKNOWN_ACTION' }, 400);
}

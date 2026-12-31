import { NextResponse } from 'next/server';

import { sameOrigin } from '@/lib/auth/account-security';
import { VANTAGE_REQUEST_STATUSES, VANTAGE_QUEUE_PAGE_SIZE, parseVantageQueue } from '@/lib/credit/vantage-operations';
import { PROVIDER_HISTORY_LIMIT } from '@/lib/credit/vantage-provider';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const params = new URL(request.url).searchParams;
  const filters = parseVantageQueue(params);
  const requestId = params.get('requestId');
  if (!filters || (requestId !== null && (!uuid.test(requestId) || filters.page !== 1))) return json({ error: 'INVALID_FILTER' }, 400);
  const cols = 'id, full_name, profile_kind, entity, appointed_by_contest, has_other_credits, requested_amount_cop, contact_phone, status, study_reference, decision_note, created_at, updated_at, decided_at';
  let queue = ctx.admin.from('vantage_credit_requests').select(cols, { count: 'exact' });
  // Exact-row selection from a priority alert works even if its status changed in another session.
  if (requestId) queue = queue.eq('id', requestId);
  else {
    queue = queue.in('status', filters.statuses);
    if (filters.profile !== 'ALL') queue = queue.eq('profile_kind', filters.profile);
  }
  const [settings, requests, operations, readiness, ...totals] = await Promise.all([
    ctx.admin.from('vantage_credit_settings').select('enabled, reason, updated_at').eq('id', true).maybeSingle(),
    queue.order('created_at', { ascending: filters.oldestFirst }).order('id', { ascending: filters.oldestFirst }).range(filters.from, filters.to),
    ctx.admin.rpc('vantage_credit_operations_snapshot_server', { p_actor_user_id: ctx.userId }),
    ctx.admin.rpc('vantage_credit_pilot_readiness_server', { p_actor_user_id: ctx.userId }),
    ...VANTAGE_REQUEST_STATUSES.map(status => ctx.admin.from('vantage_credit_requests')
      .select('id', { count: 'exact', head: true }).eq('status', status)),
  ]);
  if (filters.page > 1 && (requests.error?.code === 'PGRST103' || (requests.count !== null && filters.from >= requests.count))) {
    return json({ error: 'PAGE_OUT_OF_RANGE' }, 409);
  }
  if (settings.error || !settings.data || requests.error || requests.count === null || totals.some(r => r.error || r.count === null)) {
    return json({ error: 'READ_FAILED' }, 503);
  }
  const ids = (requests.data ?? []).map(r => r.id);
  // Snapshot returns only effective document IDs, capped at VANTAGE_QUEUE_PAGE_SIZE * 5,
  // and bounded correction history. Signed URL access remains separately audited.
  const documents = ids.length ? await ctx.admin.rpc('vantage_credit_corrections_snapshot_server', {
    p_requester_user_id: ctx.userId, p_request_ids: ids, p_admin: true,
  }) : { data: {documents: [], corrections: []}, error: null };
  if (documents.error || !Array.isArray(documents.data?.documents) || !Array.isArray(documents.data?.corrections)) return json({ error: 'READ_FAILED' }, 503);
  const providerEvents = ids.length > 0
    ? await ctx.admin.from('vantage_credit_provider_events')
      .select('request_id, sequence, event_type, provider_reference, evidence_reference, occurred_on, disbursed_amount_cop, voids_sequence, recorded_at')
      .in('request_id', ids).limit(VANTAGE_QUEUE_PAGE_SIZE * PROVIDER_HISTORY_LIMIT)
    : { data: [], error: null };
  if (providerEvents.error) return json({ error: 'READ_FAILED' }, 503);
  const approvedIds = (requests.data ?? []).filter(r => r.status === 'APPROVED').map(r => r.id);
  const preflights = approvedIds.length > 0
    ? await ctx.admin.rpc('vantage_credit_preflight_snapshot_server', { p_actor_user_id: ctx.userId, p_request_ids: approvedIds })
    : { data: [], error: null };
  const incidentData = await ctx.admin.rpc('vantage_credit_incidents_snapshot_server', {
    p_requester_user_id: ctx.userId, p_request_ids: ids, p_admin: true,
  });
  const incidentSnapshot = incidentData.error || !Array.isArray(incidentData.data?.incidents) || !Array.isArray(incidentData.data?.alerts)
    ? null : incidentData.data;
  const outcomeData = await ctx.admin.rpc('vantage_credit_outcome_reviews_snapshot_server', {
    p_actor_user_id: ctx.userId, p_request_ids: approvedIds,
  });
  const outcomeSnapshot = outcomeData.error || !Array.isArray(outcomeData.data?.rows) || !Array.isArray(outcomeData.data?.priorities)
    ? null : outcomeData.data;
  const counts = Object.fromEntries(VANTAGE_REQUEST_STATUSES.map((status, index) => [status, totals[index].count]));
  return json({ settings: settings.data, requests: requests.data ?? [], documents: documents.data.documents, corrections: documents.data.corrections, providerEvents: providerEvents.data ?? [], counts,
    operations: operations.error ? null : operations.data, pilotReadiness: readiness.error ? null : readiness.data, incidentSnapshot, outcomeSnapshot, preflights: preflights.error ? null : preflights.data,
    pagination: { page: filters.page, pageSize: VANTAGE_QUEUE_PAGE_SIZE, total: requests.count } });
}

const ERROR_MAP: Array<[string, number, string]> = [
  ['ADMIN_ACTOR_FORBIDDEN', 403, 'FORBIDDEN'], ['VANTAGE_REASON_REQUIRED', 400, 'REASON_REQUIRED'],
  ['VANTAGE_NOTE_REQUIRED', 400, 'NOTE_REQUIRED'], ['VANTAGE_SETTINGS_INVALID', 400, 'INVALID_INPUT'],
  ['VANTAGE_CORRECTION_PENDING', 409, 'CORRECTION_PENDING'], ['VANTAGE_STATE_INVALID', 409, 'STATE_INVALID'], ['VANTAGE_NOT_FOUND', 404, 'NOT_FOUND'],
];

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body: Record<string, unknown> | null = null;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return json({ error: 'INVALID_REQUEST' }, 400);
    body = JSON.parse(raw);
  } catch { body = null; }
  const id = typeof body?.id === 'string' && uuid.test(body.id) ? body.id : null;
  const note = typeof body?.note === 'string' ? body.note.trim() : '';
  const reference = typeof body?.studyReference === 'string' ? body.studyReference.trim() : null;
  if (note.length > 500 || (reference?.length ?? 0) > 120) return json({ error: 'INVALID_REQUEST' }, 400);
  let call;
  if (body?.action === 'settings' && typeof body.enabled === 'boolean') {
    call = ctx.admin.rpc('vantage_credit_set_settings_server', { p_actor_user_id: ctx.userId, p_enabled: body.enabled, p_reason: note });
  } else if (id && (body?.status === 'IN_STUDY' || body?.status === 'APPROVED' || body?.status === 'REJECTED') && body.action === 'decide') {
    call = ctx.admin.rpc('vantage_credit_decide_server', { p_actor_user_id: ctx.userId, p_request_id: id, p_new_status: body.status, p_note: note, p_study_reference: reference });
  } else return json({ error: 'INVALID_REQUEST' }, 400);
  const { data, error } = await call;
  if (error) {
    for (const [code, status, key] of ERROR_MAP) if (error.message.includes(code)) return json({ error: key }, status);
    return json({ error: 'WRITE_FAILED' }, 503);
  }
  return json({ ok: true, result: data });
}

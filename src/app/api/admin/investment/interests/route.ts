import { NextResponse, type NextRequest } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { isInterestStatus, summarizeInterestFunnel } from '@/lib/investment/interest-requests';
import { ADMIN_MFA_REQUIRED_BODY, sessionHasMfa } from '@/lib/auth/admin-mfa';

export const dynamic = 'force-dynamic';
const MAX_BODY_BYTES = 4 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
};

async function requireSuperAdmin(): Promise<{ userId: string; admin: ReturnType<typeof createAdminClient> } | NextResponse> {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: 'UNAUTHORIZED' }, 401);
  const [{ data: profile }, { data: investmentProfile }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('investment_participant_profiles').select('investment_role').eq('user_id', user.id).maybeSingle(),
  ]);
  if (profile?.role !== 'admin' || investmentProfile?.investment_role !== 'SUPER_ADMIN') return json({ error: 'FORBIDDEN' }, 403);
  if (!(await sessionHasMfa(supabase))) return json(ADMIN_MFA_REQUIRED_BODY, 403);
  return { userId: user.id, admin: createAdminClient() };
}

const PAGE = 1000;
const MAX_PAGES = 50;
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[] | null> {
  const all: T[] = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await page(i * PAGE, i * PAGE + PAGE - 1);
    if (error || !data) return null;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
  return all;
}

export async function GET(request: NextRequest) {
  const context = await requireSuperAdmin();
  if (context instanceof NextResponse) return context;
  const status = request.nextUrl.searchParams.get('status');
  if (status && status !== 'open' && !isInterestStatus(status)) return json({ error: 'INVALID_REQUEST' }, 400);
  let query = context.admin.from('investment_interest_requests')
    .select('id, user_id, modality, offering_label, share_tenths, quoted_amount_cop, term_months, message, status, user_note, internal_note, created_at, updated_at')
    .order('created_at', { ascending: false }).limit(200);
  if (status === 'open') query = query.in('status', ['SUBMITTED', 'IN_REVIEW', 'CONTACTED']);
  else if (status) query = query.eq('status', status);
  const { data: rows, error } = await query;
  if (error) return json({ error: 'READ_FAILED' }, 503);
  const userIds = Array.from(new Set((rows ?? []).map(r => r.user_id)));
  const people = new Map<string, { name: string | null; email: string | null }>();
  if (userIds.length) {
    const { data: profiles } = await context.admin.from('profiles').select('id, email, full_name').in('id', userIds);
    for (const p of profiles ?? []) people.set(p.id, { name: p.full_name, email: p.email });
  }
  // PostgREST caps each response (max_rows = 1000), so page through everything before aggregating.
  const [counts, firsts] = await Promise.all([
    fetchAll<{ id: string; modality: string; status: string; created_at: string }>((from, to) =>
      context.admin.from('investment_interest_requests').select('id, modality, status, created_at').order('created_at', { ascending: true }).order('id').range(from, to)),
    fetchAll<{ request_id: string; created_at: string }>((from, to) =>
      context.admin.from('investment_interest_request_events').select('request_id, created_at').eq('actor_kind', 'ADMIN').order('created_at', { ascending: true }).order('id').range(from, to)),
  ]);
  if (!counts || !firsts) return json({ error: 'READ_FAILED' }, 503);
  const summary: Record<string, number> = {};
  for (const c of counts) summary[c.status] = (summary[c.status] ?? 0) + 1;
  const firstResponse = new Map<string, string>();
  for (const e of firsts) if (!firstResponse.has(e.request_id)) firstResponse.set(e.request_id, e.created_at);
  const metrics = summarizeInterestFunnel(counts.map(c => ({
    modality: c.modality, status: c.status, createdAt: c.created_at, firstResponseAt: firstResponse.get(c.id) ?? null,
  })));
  return json({
    summary, metrics,
    requests: (rows ?? []).map(r => ({
      id: r.id, modality: r.modality, offeringLabel: r.offering_label, shareTenths: r.share_tenths,
      quotedAmountCop: r.quoted_amount_cop === null ? null : Number(r.quoted_amount_cop), termMonths: r.term_months,
      message: r.message, status: r.status, userNote: r.user_note, internalNote: r.internal_note,
      createdAt: r.created_at, updatedAt: r.updated_at, person: people.get(r.user_id) ?? { name: null, email: null },
    })),
  });
}

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const context = await requireSuperAdmin();
  if (context instanceof NextResponse) return context;
  let body: Record<string, unknown> | null = null;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: 'INVALID_REQUEST' }, 400);
    const parsed: unknown = JSON.parse(raw);
    body = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch { return json({ error: 'INVALID_REQUEST' }, 400); }
  if (!body || typeof body.id !== 'string' || !uuid.test(body.id) || !isInterestStatus(body.status)
    || body.status === 'WITHDRAWN' || typeof body.visibleToUser !== 'boolean') return json({ error: 'INVALID_REQUEST' }, 400);
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (note.length < 5 || note.length > 500) return json({ error: 'NOTE_REQUIRED' }, 400);
  const { data, error } = await context.admin.rpc('transition_investment_interest_request_server', {
    p_actor_user_id: context.userId, p_request_id: body.id, p_to_status: body.status, p_note: note, p_visible_to_user: body.visibleToUser,
  });
  if (error) {
    if (error.message.includes('ADMIN_ACTOR_FORBIDDEN')) return json({ error: 'FORBIDDEN' }, 403);
    if (error.message.includes('INTEREST_NOT_FOUND')) return json({ error: 'NOT_FOUND' }, 404);
    if (error.message.includes('INTEREST_TRANSITION_NOT_ALLOWED')) return json({ error: 'NOT_ALLOWED' }, 409);
    if (error.message.includes('INTEREST_NOTE_REQUIRED')) return json({ error: 'NOTE_REQUIRED' }, 400);
    return json({ error: 'UPDATE_FAILED' }, 503);
  }
  return json({ ok: true, result: data });
}

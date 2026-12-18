import { NextResponse } from 'next/server';
import { createAdminClient, createAuthenticatedRequestContext } from '@/lib/supabase/server';
import { observationInput } from '@/lib/investment/private-financing-controls';

export const dynamic = 'force-dynamic';
const columns = 'id,equity_cop,reported_principal_cop,creditor_count,obligation_count,observed_on,recorded_at,evidence_reference,source,review_status';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function authorize(request: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const context = await createAuthenticatedRequestContext(request);
  if (!context) return null;
  const { data: profile, error: profileError } = await context.supabase.from('profiles')
    .select('role').eq('id', context.user.id).maybeSingle();
  const { data: role, error: roleError } = await context.supabase.from('investment_participant_profiles')
    .select('investment_role').eq('user_id', context.user.id).maybeSingle();
  if (profileError || roleError || profile?.role !== 'admin' || role?.investment_role !== 'SUPER_ADMIN') return null;
  const { data: assurance, error } = await context.getAuthenticatorAssuranceLevel();
  if (error || assurance?.currentLevel !== 'aal2') return null;
  return context.user.id;
}

export async function GET(request: Request) {
  if (!await authorize(request)) return reply({ error: 'SUPERADMIN_MFA_REQUIRED' }, 403);
  const { data, error } = await createAdminClient().from('private_financing_observations')
    .select(columns).order('recorded_at', { ascending: false }).order('id', { ascending: false }).limit(20);
  if (error) return reply({ error: 'OBSERVATIONS_UNAVAILABLE' }, 503);
  return reply({ observations: data });
}

export async function POST(request: Request) {
  const userId = await authorize(request);
  if (!userId) return reply({ error: 'SUPERADMIN_MFA_REQUIRED' }, 403);
  const origin = request.headers.get('origin');
  const allowedOrigin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  if (!origin || origin !== new URL(allowedOrigin).origin) return reply({ error: 'INVALID_ORIGIN' }, 403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({ error: 'INVALID_CONTENT_TYPE' }, 415);
  if (Number(request.headers.get('content-length') || 0) > 4096) return reply({ error: 'BODY_TOO_LARGE' }, 413);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > 4096) return reply({ error: 'BODY_TOO_LARGE' }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return reply({ error: 'INVALID_INPUT' }, 400); }
  const parsed = observationInput.safeParse(body);
  if (!parsed.success) return reply({ error: 'INVALID_INPUT' }, 400);
  const { data, error } = await createAdminClient().from('private_financing_observations')
    .insert({ ...parsed.data, recorded_by: userId, source: 'admin_entry' }).select(columns).single();
  if (error) return reply({ error: 'SAVE_FAILED' }, 503);
  return reply({ observation: data }, 201);
}

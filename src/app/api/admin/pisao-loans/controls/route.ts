import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';
const day = /^\d{4}-\d{2}-\d{2}$/;

// Closed-offer controls: invitations, aggregate usage and the certified usury ceilings.
export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const [invitations, certifications, open] = await Promise.all([
    ctx.admin.from('pisao_loan_invitations').select('user_id, invited_at').is('revoked_at', null).order('invited_at', { ascending: false }).limit(200),
    ctx.admin.from('pisao_rate_certifications').select('seq, valid_from, valid_to, resolution, smmlv_cop, ceiling_up_to_6_bp, ceiling_up_to_25_bp, ceiling_up_to_120_bp').order('seq', { ascending: false }).limit(6),
    ctx.admin.from('pisao_loans').select('user_id').in('status', ['AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE']).limit(200),
  ]);
  if (invitations.error || certifications.error || open.error) return json({ error: 'READ_FAILED' }, 503);
  const ids = (invitations.data ?? []).map(i => i.user_id);
  const emails = new Map<string, string>();
  if (ids.length) {
    const { data: profiles } = await ctx.admin.from('profiles').select('id, email').in('id', ids);
    for (const p of profiles ?? []) emails.set(p.id, p.email);
  }
  return json({
    invitations: (invitations.data ?? []).map(i => ({ userId: i.user_id, email: emails.get(i.user_id) ?? null, invitedAt: i.invited_at })),
    certifications: certifications.data ?? [],
    usage: { obligations: (open.data ?? []).length, maxObligations: 45, lenders: new Set((open.data ?? []).map(l => l.user_id)).size, maxLenders: 18 },
  });
}

const ERROR_MAP: Array<[string, number, string]> = [
  ['PISAO_SETTINGS_REASON_REQUIRED', 400, 'REASON_REQUIRED'], ['PISAO_NOT_FOUND', 404, 'NOT_FOUND'],
  ['ADMIN_ACTOR_FORBIDDEN', 403, 'FORBIDDEN'], ['pisao_rate_certifications', 400, 'INVALID_REQUEST'],
];
// Percent typed by the administrator ("64.67") to integer basis points, without floating point.
const basisPoints = (v: unknown) => {
  const m = typeof v === 'string' ? /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(v.trim()) : null;
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
};

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body: Record<string, unknown> | null = null;
  try { body = JSON.parse(await request.text()); } catch { body = null; }
  const action = body?.action;
  const reason = typeof body?.reason === 'string' ? body.reason : '';
  let call;
  if ((action === 'invite' || action === 'revoke') && typeof body?.email === 'string' && body.email.trim()) {
    // ilike without wildcards gives a case-insensitive exact match.
    const email = body.email.trim().replace(/[\\%_]/g, '\\$&');
    const { data: people, error } = await ctx.admin.from('profiles').select('id').ilike('email', email).limit(2);
    if (error) return json({ error: 'UNAVAILABLE' }, 503);
    if (!people || people.length !== 1) return json({ error: 'NOT_FOUND' }, 404);
    call = ctx.admin.rpc('set_pisao_loan_invitation_server', { p_actor_user_id: ctx.userId, p_user_id: people[0].id, p_invited: action === 'invite', p_reason: reason });
  } else if (action === 'certify') {
    const { validFrom, validTo, resolution, smmlv } = body ?? {};
    const [small, medium, large] = [basisPoints(body?.upTo6), basisPoints(body?.upTo25), basisPoints(body?.upTo120)];
    if (typeof validFrom !== 'string' || !day.test(validFrom) || typeof validTo !== 'string' || !day.test(validTo)
      || typeof resolution !== 'string' || typeof smmlv !== 'number' || !Number.isSafeInteger(smmlv)
      || small === null || medium === null || large === null) return json({ error: 'INVALID_REQUEST' }, 400);
    call = ctx.admin.rpc('record_pisao_rate_certification_server', {
      p_actor_user_id: ctx.userId, p_valid_from: validFrom, p_valid_to: validTo, p_resolution: resolution, p_smmlv_cop: smmlv,
      p_ceiling_up_to_6_bp: small, p_ceiling_up_to_25_bp: medium, p_ceiling_up_to_120_bp: large, p_reason: reason,
    });
  } else return json({ error: 'INVALID_REQUEST' }, 400);
  const { data, error } = await call;
  if (error) {
    const hit = ERROR_MAP.find(([code]) => error.message.includes(code));
    return hit ? json({ error: hit[2] }, hit[1]) : json({ error: 'UNAVAILABLE' }, 503);
  }
  return json({ ok: true, result: data });
}

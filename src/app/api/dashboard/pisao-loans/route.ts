import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { bogotaTimestamp, buildLoanContract, newPaymentReference, parseLoanSelection } from '@/lib/investment/pisao-loans';
import { readPisaoInstallments } from '@/lib/investment/pisao-installments-read';
import { bogotaToday } from '@/lib/investment/pisao-overdue';
import { pendingContractFields } from '@/lib/investment/pisao-mutuo-contract';

export const dynamic = 'force-dynamic';
const MAX_BODY_BYTES = 2 * 1024;
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' },
});

async function authenticate(request: Request) {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  const auth = await createAuthenticatedRequestContext(request);
  if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
  return auth;
}

async function isEnabled(admin: ReturnType<typeof createAdminClient>) {
  const { data } = await admin.from('pisao_loan_settings').select('enabled, approved_contract_version').eq('singleton', true).maybeSingle();
  return Boolean(data?.enabled) && pendingContractFields().length === 0;
}

// The offer is closed: only lenders a SUPER_ADMIN invited may open a new request (the SQL re-checks).
async function isInvited(admin: ReturnType<typeof createAdminClient>, userId: string) {
  const { data } = await admin.from('pisao_loan_invitations').select('user_id').eq('user_id', userId).is('revoked_at', null).maybeSingle();
  return Boolean(data);
}

// Same selection as the SQL (today in Bogota, latest record): the contract states the classification it signs under.
async function currentCertification(admin: ReturnType<typeof createAdminClient>) {
  const today = bogotaToday();
  const { data } = await admin.from('pisao_rate_certifications')
    .select('valid_from, valid_to, resolution, smmlv_cop, ceiling_up_to_6_bp, ceiling_up_to_25_bp, ceiling_up_to_120_bp')
    .lte('valid_from', today).gte('valid_to', today).order('seq', { ascending: false }).limit(1).maybeSingle();
  return data ?? null;
}

// Own loans only; every query is scoped to the authenticated user id.
export async function GET(request: Request) {
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const admin = createAdminClient();
    await admin.rpc('expire_stale_pisao_loans_server');
    const { data: loans, error } = await admin.from('pisao_loans')
      .select('id, amount_cop, term_months, status, payment_reference, accepted_at, expires_at, proof_submitted_at, confirmed_at, review_note, contract_version, contract_snapshot, created_at')
      .eq('user_id', auth.user.id).order('created_at', { ascending: false }).limit(50);
    if (error) return json({ error: 'UNAVAILABLE' }, 503);
    const ids = (loans ?? []).filter(l => l.status === 'ACTIVE' || l.status === 'COMPLETED').map(l => l.id);
    const inst = await readPisaoInstallments(admin, ids);
    if (inst.error) return json({ error: 'UNAVAILABLE' }, 503);
    return json({ enabled: await isEnabled(admin), invited: await isInvited(admin, auth.user.id), loans: loans ?? [], installments: inst.data });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: 'INVALID_REQUEST' }, 400);
    let body: Record<string, unknown> | null = null;
    try { body = JSON.parse(raw); } catch { body = null; }
    const selection = parseLoanSelection(body);
    const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey : '';
    if (!selection || idempotencyKey.length < 8 || idempotencyKey.length > 100) return json({ error: 'INVALID_REQUEST' }, 400);
    const admin = createAdminClient();
    if (!(await isEnabled(admin))) return json({ error: 'DISABLED' }, 409);
    const { data: profile } = await admin.from('profiles').select('full_name, email, kyc_status').eq('id', auth.user.id).maybeSingle();
    if (!profile || profile.kyc_status !== 'verified') return json({ error: 'KYC_REQUIRED' }, 403);

    if (!(await isInvited(admin, auth.user.id))) return json({ error: 'INVITATION_REQUIRED' }, 403);

    // Contract preview: returns the exact text the user will accept; nothing is stored.
    const acceptedAt = new Date();
    const reference = newPaymentReference();
    const certification = await currentCertification(admin);
    const contract = buildLoanContract({
      fullName: profile.full_name?.trim() || profile.email, email: profile.email,
      amount: selection.amount, term: selection.term, reference, acceptedAt,
      certification,
    });
    if (!contract) return json({ error: certification ? 'DISABLED' : 'RATE_UNAVAILABLE' }, 409);
    if (body?.accept !== true) return json({ ok: true, preview: true, contractText: contract.text.replace(reference, 'PISAO-(se asigna al firmar)').replace(bogotaTimestamp(acceptedAt), '(se fija al firmar)') });

    // Idempotent replay is resolved by the RPC from (user, key) before anything else is written.
    const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
    const { data, error } = await admin.rpc('create_pisao_loan_server', {
      p_user_id: auth.user.id, p_amount_cop: selection.amount, p_term_months: selection.term,
      p_contract_version: contract.version, p_contract_sha256: contract.sha256, p_contract_snapshot: contract.text,
      p_accepted_ip: forwarded.slice(0, 64), p_idempotency_key: idempotencyKey,
      p_payment_reference: reference, p_accepted_at: acceptedAt.toISOString(),
    });
    if (error) {
      for (const [code, status, key] of [['PISAO_OPEN_LIMIT', 409, 'OPEN_LIMIT'], ['PISAO_LOANS_DISABLED', 409, 'DISABLED'], ['PISAO_KYC_REQUIRED', 403, 'KYC_REQUIRED'],
        ['PISAO_INVITATION_REQUIRED', 403, 'INVITATION_REQUIRED'], ['PISAO_OFFER_LIMIT', 409, 'OFFER_LIMIT'],
        ['PISAO_RATE_UNCERTIFIED', 409, 'RATE_UNAVAILABLE'], ['PISAO_RATE_ABOVE_LIMIT', 409, 'RATE_UNAVAILABLE']] as const) {
        if (error.message.includes(code)) return json({ error: key }, status);
      }
      return json({ error: 'UNAVAILABLE' }, 503);
    }
    return json({ ok: true, result: data }, data?.replayed ? 200 : 201);
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

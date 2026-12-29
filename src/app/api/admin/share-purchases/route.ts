import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { mapShareError, SHARE_PAYMENT_ENTITIES, SHARE_RECIPIENT_LIMIT } from '@/lib/investment/share-purchases';
import { pendingShareContractFields, SHARE_CONTRACT_VERSION } from '@/lib/investment/share-purchase-contract';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const [availability, destinations, purchases, settings, register, invitations, policy] = await Promise.all([
    ctx.admin.rpc('share_offering_availability_server'),
    ctx.admin.from('share_payment_destinations').select('payment_entity, display_name, instructions, uses_pisao_qr, enabled'),
    ctx.admin.from('share_purchases')
      .select('id, user_id, offering_id, tenths, amount_cop, status, payment_reference, payment_entity, expires_at, proof_submitted_at, confirmed_at, review_note, created_at, first_approved_by, first_approved_at, refund_reference, refunded_at')
      .order('created_at', { ascending: false }).limit(100),
    ctx.admin.from('share_contract_settings').select('approved_contract_version, reason, changed_at').eq('singleton', true).maybeSingle(),
    ctx.admin.from('share_register_entries').select('id, purchase_id, offering_id, holder_name, entry_type, tenths, created_at').order('created_at', { ascending: false }).limit(200),
    ctx.admin.from('share_invitations').select('offering_id, user_id, payment_entity, active, invited_at, revoked_at').order('invited_at', { ascending: false }).limit(500),
    ctx.admin.from('share_approval_policy').select('smmlv_cop, double_approval_enabled, reason').eq('singleton', true).maybeSingle(),
  ]);
  if (availability.error || destinations.error || purchases.error || settings.error || register.error || invitations.error || policy.error) return json({ error: 'READ_FAILED' }, 503);
  const ids = [...new Set([...(purchases.data ?? []).map(p => p.user_id), ...(invitations.data ?? []).map(i => i.user_id), ...(purchases.data ?? []).map(p => p.first_approved_by).filter((v): v is string => typeof v === 'string')])];
  const { data: profiles } = ids.length ? await ctx.admin.from('profiles').select('id, full_name, email').in('id', ids) : { data: [] };
  const emails = new Map((profiles ?? []).map(p => [p.id, p.email ?? '']));
  const names = new Map((profiles ?? []).map(p => [p.id, p.full_name?.trim() || p.email || 'Sin nombre']));
  return json({
    offerings: (availability.data ?? []).map((o: Record<string, unknown>) => ({ ...o, contract_pending: pendingShareContractFields(String(o.offering_id)) })),
    destinations: destinations.data ?? [],
    contract: { codeVersion: SHARE_CONTRACT_VERSION, approvedVersion: settings.data?.approved_contract_version ?? null, reason: settings.data?.reason ?? null },
    register: register.data ?? [],
    purchases: (purchases.data ?? []).map(p => ({ ...p, buyer: names.get(p.user_id) ?? 'Sin nombre', first_approver: p.first_approved_by ? names.get(p.first_approved_by) ?? 'Otro administrador' : null })),
    invitations: (invitations.data ?? []).map(i => ({ ...i, name: names.get(i.user_id) ?? 'Sin nombre', email: emails.get(i.user_id) ?? '' })),
    recipientLimit: SHARE_RECIPIENT_LIMIT,
    approvalPolicy: { smmlvCop: policy.data?.smmlv_cop ?? null, doubleApprovalEnabled: policy.data?.double_approval_enabled ?? true, reason: policy.data?.reason ?? null },
  });
}

type Body = Record<string, unknown>;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'FORBIDDEN_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const b = await request.json().catch(() => null) as Body | null;
  if (!b || typeof b.action !== 'string') return json({ error: 'INVALID_REQUEST' }, 400);

  let result;
  if (b.action === 'confirm') {
    if (typeof b.id !== 'string' || !uuid.test(b.id) || !Number.isSafeInteger(b.receivedAmountCop)) return json({ error: 'INVALID_REQUEST' }, 400);
    result = await ctx.admin.rpc('confirm_share_purchase_payment_server', {
      p_actor_user_id: ctx.userId, p_purchase_id: b.id, p_received_amount_cop: b.receivedAmountCop, p_note: str(b.note, 500),
    });
  } else if (b.action === 'reject' || b.action === 'reverse') {
    if (typeof b.id !== 'string' || !uuid.test(b.id)) return json({ error: 'INVALID_REQUEST' }, 400);
    // Revertir exige el soporte del reintegro bancario (referencia, monto entero y fecha); rechazar no.
    const refunded = typeof b.refundedAt === 'string' ? new Date(b.refundedAt) : null;
    if (b.action === 'reverse' && (!Number.isSafeInteger(b.refundAmountCop) || !refunded || Number.isNaN(refunded.getTime()))) return json({ error: 'REFUND_PROOF_REQUIRED' }, 400);
    result = await ctx.admin.rpc('close_share_purchase_server', {
      p_actor_user_id: ctx.userId, p_purchase_id: b.id, p_action: b.action === 'reject' ? 'REJECT' : 'REVERSE', p_note: str(b.note, 500),
      ...(b.action === 'reverse' ? { p_refund_reference: str(b.refundReference, 80), p_refund_amount_cop: b.refundAmountCop, p_refunded_at: refunded?.toISOString() } : {}),
    });
  } else if (b.action === 'set_invitation') {
    // Se invita por correo a una persona que ya tiene cuenta; el tope por sociedad receptora lo aplica la base de datos.
    const email = str(b.email, 200).trim().toLowerCase();
    if (typeof b.offeringId !== 'string' || typeof b.invite !== 'boolean' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'INVALID_REQUEST' }, 400);
    const { data: person } = await ctx.admin.from('profiles').select('id').ilike('email', email.replace(/[\\%_]/g, c => `\\${c}`)).limit(2);
    if (!person || person.length !== 1) return json({ error: 'USER_NOT_FOUND' }, 404);
    result = await ctx.admin.rpc('set_share_invitation_server', {
      p_actor_user_id: ctx.userId, p_offering_id: b.offeringId, p_user_id: person[0].id, p_invite: b.invite, p_note: str(b.note, 300),
    });
  } else if (b.action === 'set_approval_policy') {
    const smmlv = b.smmlvCop === null || b.smmlvCop === '' || b.smmlvCop === undefined ? null : b.smmlvCop;
    if ((smmlv !== null && (!Number.isSafeInteger(smmlv) || (smmlv as number) <= 0)) || typeof b.enabled !== 'boolean') return json({ error: 'INVALID_REQUEST' }, 400);
    result = await ctx.admin.rpc('set_share_approval_policy_server', {
      p_actor_user_id: ctx.userId, p_smmlv_cop: smmlv, p_double_approval_enabled: b.enabled, p_reason: str(b.reason, 500),
    });
  } else if (b.action === 'set_offering') {
    if (typeof b.offeringId !== 'string' || typeof b.enabled !== 'boolean') return json({ error: 'INVALID_REQUEST' }, 400);
    result = await ctx.admin.rpc('set_share_offering_enabled_server', {
      p_actor_user_id: ctx.userId, p_offering_id: b.offeringId, p_enabled: b.enabled, p_reason: str(b.reason, 500),
    });
  } else if (b.action === 'set_contract_version') {
    // Aprobar = declarar que el texto de esa versión está listo para usarse; null/vacío lo retira.
    const version = typeof b.version === 'string' ? b.version.trim().slice(0, 60) : '';
    result = await ctx.admin.rpc('set_share_contract_settings_server', {
      p_actor_user_id: ctx.userId, p_approved_contract_version: version, p_reason: str(b.reason, 500),
    });
  } else if (b.action === 'set_destination') {
    if (!(SHARE_PAYMENT_ENTITIES as readonly string[]).includes(String(b.paymentEntity)) || typeof b.enabled !== 'boolean') return json({ error: 'INVALID_REQUEST' }, 400);
    result = await ctx.admin.rpc('set_share_payment_destination_server', {
      p_actor_user_id: ctx.userId, p_payment_entity: b.paymentEntity, p_instructions: str(b.instructions, 600),
      p_uses_pisao_qr: b.usesPisaoQr === true, p_enabled: b.enabled,
    });
  } else return json({ error: 'UNKNOWN_ACTION' }, 400);

  if (result.error) {
    const mapped = mapShareError(result.error.message);
    // Violaciones de CHECK (p. ej. destino habilitado sin instrucciones) llegan como errores de restricción.
    if (!mapped && /violates check constraint/i.test(result.error.message)) return json({ error: 'INVALID_REQUEST' }, 400);
    return mapped ? json({ error: mapped.key }, mapped.status) : json({ error: 'UNAVAILABLE' }, 503);
  }
  return json({ ok: true, result: result.data });
}

import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { parseShareTenths } from '@/lib/investment/share-offerings';
import { mapShareError, newShareReference, SHARE_RISK_ACK_VERSION } from '@/lib/investment/share-purchases';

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

// Disponibilidad de todas las ofertas y las compras propias (siempre filtradas por el usuario autenticado).
export async function GET(request: Request) {
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const admin = createAdminClient();
    const [availability, purchases, destinations] = await Promise.all([
      admin.rpc('share_offering_availability_server'),
      admin.from('share_purchases')
        .select('id, offering_id, tenths, amount_cop, status, payment_reference, payment_entity, expires_at, proof_submitted_at, confirmed_at, review_note, created_at')
        .eq('user_id', auth.user.id).order('created_at', { ascending: false }).limit(50),
      admin.from('share_payment_destinations').select('payment_entity, display_name, instructions, uses_pisao_qr, enabled'),
    ]);
    if (availability.error || purchases.error || destinations.error) return json({ error: 'UNAVAILABLE' }, 503);
    const open = new Set((purchases.data ?? []).filter(p => p.status === 'AWAITING_PAYMENT').map(p => p.payment_entity));
    return json({
      offerings: (availability.data ?? []).map((o: Record<string, unknown>) => ({
        offeringId: o.offering_id, maxTenths: o.max_tenths, availableTenths: o.available_tenths,
        pricePerPercentCop: o.price_per_percent_cop, open: Boolean(o.enabled) && Boolean(o.destination_ready),
      })),
      purchases: purchases.data ?? [],
      // Las instrucciones de pago solo se entregan para entidades donde el usuario ya tiene una reserva abierta.
      destinations: (destinations.data ?? []).filter(d => open.has(d.payment_entity)).map(d => ({
        paymentEntity: d.payment_entity, displayName: d.display_name, instructions: d.instructions, usesPisaoQr: d.uses_pisao_qr,
      })),
    });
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
    const offeringId = typeof body?.offeringId === 'string' ? body.offeringId : '';
    const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey : '';
    // El tope real lo aplica la base de datos (disponibilidad atómica); aquí solo se valida el formato de décimas.
    const tenths = typeof body?.percentage === 'string' ? parseShareTenths(body.percentage, 100) : null;
    if (!offeringId || tenths === null || body?.acceptRisk !== true || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
      return json({ error: 'INVALID_REQUEST' }, 400);
    }
    const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
    const { data, error } = await createAdminClient().rpc('create_share_purchase_server', {
      p_user_id: auth.user.id, p_offering_id: offeringId, p_tenths: tenths, p_idempotency_key: idempotencyKey,
      p_payment_reference: newShareReference(), p_risk_ack_version: SHARE_RISK_ACK_VERSION, p_risk_ack_ip: forwarded.slice(0, 64),
    });
    if (error) {
      const mapped = mapShareError(error.message);
      return mapped ? json({ error: mapped.key }, mapped.status) : json({ error: 'UNAVAILABLE' }, 503);
    }
    return json({ ok: true, result: data }, data?.replayed ? 200 : 201);
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}

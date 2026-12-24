import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { mapShareError } from '@/lib/investment/share-purchases';
import { parseOfferingProfile } from '@/lib/investment/share-offering-info';
import { shareOfferings } from '@/lib/investment/share-offerings';

export const dynamic = 'force-dynamic';
const MAX_BODY_BYTES = 40 * 1024;

export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const { data, error } = await ctx.admin.from('share_offering_profiles')
    .select('offering_id, draft, published, version, draft_updated_at, published_at').order('offering_id');
  if (error) return json({ error: 'READ_FAILED' }, 503);
  return json({ profiles: data ?? [] });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'FORBIDDEN_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > MAX_BODY_BYTES) return json({ error: 'INVALID_REQUEST' }, 413);
  const raw = await request.text().catch(() => '');
  if (raw.length > MAX_BODY_BYTES) return json({ error: 'INVALID_REQUEST' }, 413);
  let b: Record<string, unknown>;
  try { b = JSON.parse(raw); } catch { return json({ error: 'INVALID_REQUEST' }, 400); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ error: 'INVALID_REQUEST' }, 400);
  const offeringId = typeof b.offeringId === 'string' ? b.offeringId : '';
  if (!shareOfferings.some(o => o.id === offeringId)) return json({ error: 'INVALID_REQUEST' }, 400);

  let result;
  if (b.action === 'save_draft') {
    // La validación estricta ocurre aquí y se repite en la base; solo se envía el contenido normalizado.
    const content = parseOfferingProfile(b.draft);
    if (!content) return json({ error: 'PROFILE_INVALID' }, 400);
    result = await ctx.admin.rpc('save_share_offering_profile_draft_server', {
      p_actor_user_id: ctx.userId, p_offering_id: offeringId, p_draft: content,
    });
  } else if (b.action === 'publish') {
    result = await ctx.admin.rpc('publish_share_offering_profile_server', { p_actor_user_id: ctx.userId, p_offering_id: offeringId });
  } else if (b.action === 'unpublish') {
    result = await ctx.admin.rpc('unpublish_share_offering_profile_server', {
      p_actor_user_id: ctx.userId, p_offering_id: offeringId, p_reason: typeof b.reason === 'string' ? b.reason.slice(0, 500) : '',
    });
  } else return json({ error: 'UNKNOWN_ACTION' }, 400);

  if (result.error) {
    const mapped = mapShareError(result.error.message);
    return mapped ? json({ error: mapped.key }, mapped.status) : json({ error: 'UNAVAILABLE' }, 503);
  }
  return json({ ok: true, result: result.data });
}

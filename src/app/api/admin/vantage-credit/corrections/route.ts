import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { VANTAGE_DOCUMENT_KINDS, type VantageDocumentKind } from '@/lib/credit/vantage-credit';
import { VANTAGE_CORRECTION_REASONS } from '@/lib/credit/vantage-corrections';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' },403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 1024) return json({ error: 'INVALID_REQUEST' },400);
    const b = JSON.parse(raw);
    if (!b || typeof b !== 'object' || Array.isArray(b) || !isId(b.correctionId) || b.confirmed !== true) return json({ error: 'INVALID_REQUEST' },400);
    let result;
    if (b.action === 'open' && Object.keys(b).every(k => ['action','correctionId','requestId','kind','reason','confirmed'].includes(k)) &&
        isId(b.requestId) && VANTAGE_DOCUMENT_KINDS.includes(b.kind as VantageDocumentKind) &&
        typeof b.reason === 'string' && Object.hasOwn(VANTAGE_CORRECTION_REASONS,b.reason)) {
      result = await ctx.admin.rpc('vantage_credit_open_correction_server', { p_actor_user_id: ctx.userId, p_request_id: b.requestId, p_correction_id: b.correctionId,p_kind:b.kind,p_reason:b.reason });
    } else if (b.action === 'review' && Object.keys(b).every(k => ['action','correctionId','decision','confirmed'].includes(k)) &&
        ['ACCEPTED','REJECTED','WITHDRAWN'].includes(b.decision)) {
      result = await ctx.admin.rpc('vantage_credit_review_correction_server',{p_actor_user_id:ctx.userId,p_correction_id:b.correctionId,p_decision:b.decision});
    } else return json({error:'INVALID_REQUEST'},400);
    if (result.error) {
      const m = result.error.message;
      if (m.includes('ADMIN_ACTOR_FORBIDDEN')) return json({error:'FORBIDDEN'},403);
      if (m.includes('VANTAGE_NOT_FOUND')) return json({error:'NOT_FOUND'},404);
      if (m.includes('VANTAGE_CORRECTION_INVALID')) return json({error:'INVALID_REQUEST'},400);
      if (m.includes('VANTAGE_CORRECTION_')) return json({error:'CORRECTION_CONFLICT'},409);
      return json({error:'WRITE_FAILED'},503);
    }
    return json({ok:true,result:result.data});
  } catch {return json({error:'INVALID_REQUEST'},400);}
}

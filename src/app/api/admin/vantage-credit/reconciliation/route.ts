import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { isOutcomeChannel, isOutcomeReason } from '@/lib/credit/vantage-reconciliation';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const bounded = (v:unknown,min:number,max:number): v is number => typeof v==='number' && Number.isInteger(v) && v>=min && v<=max;

export async function POST(request:Request) {
  if (!sameOrigin(request)) return json({error:'INVALID_ORIGIN'},403);
  const ctx=await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body:Record<string,unknown>;
  try {
    const raw=await request.text();
    if (new TextEncoder().encode(raw).byteLength>2048) return json({error:'INVALID_REQUEST'},400);
    body=JSON.parse(raw);
    if (!body || typeof body!=='object' || Array.isArray(body)) return json({error:'INVALID_REQUEST'},400);
  } catch {return json({error:'INVALID_REQUEST'},400);}
  const {id,expectedVersion,expectedSequence,expectedRevision,disposition,channel,reason,idempotencyKey,confirmed}=body;
  if (Object.keys(body).some(k=>!['id','expectedVersion','expectedSequence','expectedRevision','disposition','channel','reason','idempotencyKey','confirmed'].includes(k))
    || typeof id!=='string' || !uuid.test(id) || typeof idempotencyKey!=='string' || !uuid.test(idempotencyKey)
    || !bounded(expectedVersion,1,30) || !bounded(expectedSequence,1,expectedVersion) || !bounded(expectedRevision,0,29)
    || (disposition!=='MATCHED' && disposition!=='DISCREPANCY') || !isOutcomeChannel(channel)
    || (disposition==='MATCHED'?reason!==null:!isOutcomeReason(reason)) || confirmed!==true) return json({error:'INVALID_REQUEST'},400);
  const {data,error}=await ctx.admin.rpc('vantage_credit_record_outcome_review_server',{
    p_actor_user_id:ctx.userId,p_request_id:id,p_expected_version:expectedVersion,p_expected_sequence:expectedSequence,
    p_expected_revision:expectedRevision,p_disposition:disposition,p_channel:channel,p_reason:reason,
    p_idempotency_key:idempotencyKey,p_confirmed:confirmed,
  });
  if (error) {
    if (error.message.includes('ADMIN_ACTOR_FORBIDDEN')) return json({error:'FORBIDDEN'},403);
    if (error.message.includes('VANTAGE_NOT_FOUND')) return json({error:'NOT_FOUND'},404);
    if (error.message.includes('VANTAGE_OUTCOME_INVALID')) return json({error:'INVALID_REQUEST'},400);
    if (error.message.includes('VANTAGE_OUTCOME_CONFLICT')) return json({error:'STATE_CONFLICT'},409);
    return json({error:'WRITE_FAILED'},503);
  }
  return json({ok:true,result:data});
}

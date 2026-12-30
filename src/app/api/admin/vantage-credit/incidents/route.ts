import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { INCIDENT_REASONS } from '@/lib/credit/vantage-incidents';
import { PROVIDER_HISTORY_LIMIT } from '@/lib/credit/vantage-provider';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validUuid = (v: unknown): v is string => typeof v === 'string' && uuid.test(v);

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({error:'INVALID_ORIGIN'},403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  let body: Record<string,unknown>;
  try {
    const raw=await request.text();
    if (new TextEncoder().encode(raw).byteLength>1024) return json({error:'INVALID_REQUEST'},400);
    body=JSON.parse(raw);
    if (!body || typeof body!=='object' || Array.isArray(body) ||
        !Object.keys(body).every(k=>['requestId','incidentId','action','kind','evidence','occurredOn','expectedVersion','confirmed'].includes(k)))
      return json({error:'INVALID_REQUEST'},400);
  } catch {return json({error:'INVALID_REQUEST'},400);}
  const {requestId,incidentId,action,kind,evidence,occurredOn,expectedVersion,confirmed}=body;
  if (!validUuid(requestId)||!validUuid(incidentId)||confirmed!==true||
      typeof action!=='string'||!['OPEN','RESOLVED','WITHDRAWN'].includes(action)||
      (action==='OPEN' ? typeof kind!=='string'||!Object.hasOwn(INCIDENT_REASONS,kind) : kind!==null)||
      typeof evidence!=='string'||!/^([A-Za-z0-9][A-Za-z0-9._/-]{2,79})$/.test(evidence.trim())||!/[A-Za-z]/.test(evidence)||
      typeof occurredOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)||
      typeof expectedVersion!=='number'||!Number.isInteger(expectedVersion)||expectedVersion<1||expectedVersion>PROVIDER_HISTORY_LIMIT)
    return json({error:'INVALID_REQUEST'},400);
  const {data,error}=await ctx.admin.rpc('vantage_credit_record_incident_server',{
    p_actor_user_id:ctx.userId,p_request_id:requestId,p_incident_id:incidentId,p_action:action,p_kind:kind,
    p_evidence:evidence.trim(),p_occurred_on:occurredOn,p_expected_version:expectedVersion,p_confirmed:confirmed,
  });
  if (error) {
    if (error.message.includes('ADMIN_ACTOR_FORBIDDEN')) return json({error:'FORBIDDEN'},403);
    if (error.message.includes('VANTAGE_NOT_FOUND')) return json({error:'NOT_FOUND'},404);
    if (error.message.includes('VANTAGE_INCIDENT_INVALID')||['22007','22008'].includes(error.code)) return json({error:'INVALID_REQUEST'},400);
    if (/VANTAGE_INCIDENT_(CONFLICT|LIMIT)/.test(error.message)) return json({error:'STATE_CONFLICT'},409);
    return json({error:'WRITE_FAILED'},503);
  }
  return json({ok:true,result:data});
}

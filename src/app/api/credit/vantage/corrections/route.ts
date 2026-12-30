import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { consumeAuthenticatedRateLimit } from '@/lib/security/api-rate-limit';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
export const dynamic = 'force-dynamic';
const BUCKET = 'vantage-credit-documents';
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const TYPES = ['image/jpeg','image/png','image/webp','application/pdf'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown,status=200) => NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
function matchesDeclaredFileType(b: Buffer, mime: string) {
  if (mime === 'image/jpeg') return b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mime === 'image/png') return b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === 'image/webp') return b.length >= 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP';
  if (mime === 'application/pdf') return b.length >= 5 && b.subarray(0, 5).toString('ascii') === '%PDF-';
  return false;
}

async function readBoundedBody(request: NextRequest) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_FILE_BYTES) { await reader.cancel('document exceeds 8 MB'); return null; }
    chunks.push(Buffer.from(value));
  }
  return total === 0 ? null : Buffer.concat(chunks, total);
}


function failure(message: string) {
  if (message.includes('VANTAGE_NOT_FOUND')) return json({error:'NOT_FOUND'},404);
  if (message.includes('VANTAGE_KYC_REQUIRED')) return json({error:'KYC_REQUIRED'},403);
  if (message.includes('VANTAGE_CORRECTION_FILE_LOCKED')) return json({error:'FILE_LOCKED'},409);
  if (message.includes('VANTAGE_CORRECTION_')) return json({error:'CORRECTION_CONFLICT'},409);
  return json({error:'UNAVAILABLE'},503);
}
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({error:'INVALID_ORIGIN'},403);
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({error:'UNAVAILABLE'},503);
  try {
    const auth=await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({error:'UNAUTHENTICATED'},401);
    const rate=await consumeAuthenticatedRateLimit(auth.supabase,'investment.payment-proof');
    if (!rate.allowed) return json({error:'RATE_LIMITED'},429);
    const id=request.headers.get('x-correction-id');
    if (!id || !uuid.test(id)) return json({error:'INVALID_REQUEST'},400);
    const mime=(request.headers.get('content-type')??'').split(';',1)[0].trim().toLowerCase();
    if (!TYPES.includes(mime)) return json({error:'UNSUPPORTED_TYPE'},415);
    if (Number(request.headers.get('content-length')??0)>MAX_FILE_BYTES) return json({error:'TOO_LARGE'},413);
    const bytes=await readBoundedBody(request);
    if (!bytes) return json({error:'TOO_LARGE_OR_EMPTY'},413);
    if (!matchesDeclaredFileType(bytes,mime)) return json({error:'TYPE_MISMATCH'},415);
    const sha=createHash('sha256').update(bytes).digest('hex');
    const admin=createAdminClient();
    // Metadata is durable before storage upload, including interrupted uploads.
    const reserved=await admin.rpc('vantage_credit_reserve_correction_server',{
      p_user_id:auth.user.id,p_correction_id:id,p_sha256:sha,p_mime:mime,p_size_bytes:bytes.length
    });
    if (reserved.error) return failure(reserved.error.message);
    if (typeof reserved.data?.path!=='string' || !reserved.data.path.startsWith(auth.user.id+'/')) return json({error:'UNAVAILABLE'},503);
    // No overwrite; a previous attempt may already have stored these exact bytes.
    if (!reserved.data.submitted) await admin.storage.from(BUCKET).upload(reserved.data.path,bytes,{contentType:mime,upsert:false});
    const submitted=await admin.rpc('vantage_credit_submit_correction_server',{p_user_id:auth.user.id,p_correction_id:id,p_sha256:sha});
    if (submitted.error) return failure(submitted.error.message);
    return json({ok:true},201);
  } catch {return json({error:'UNAVAILABLE'},503);}
}

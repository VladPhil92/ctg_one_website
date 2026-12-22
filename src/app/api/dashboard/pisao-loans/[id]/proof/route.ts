import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { consumeAuthenticatedRateLimit } from '@/lib/security/api-rate-limit';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MIME_EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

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
    if (total > MAX_FILE_BYTES) { await reader.cancel('proof exceeds 8 MB'); return null; }
    chunks.push(Buffer.from(value));
  }
  return total === 0 ? null : Buffer.concat(chunks, total);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const { id } = await params;
  if (!uuid.test(id)) return json({ error: 'INVALID_REQUEST' }, 400);
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return json({ error: 'UNAUTHENTICATED' }, 401);
  const rate = await consumeAuthenticatedRateLimit(client, 'investment.payment-proof');
  if (!rate.allowed) return json({ error: 'RATE_LIMITED' }, 429);

  const mime = (request.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
  const extension = MIME_EXTENSIONS[mime];
  if (!extension) return json({ error: 'UNSUPPORTED_TYPE' }, 415);
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_FILE_BYTES) return json({ error: 'TOO_LARGE' }, 413);
  const bytes = await readBoundedBody(request);
  if (!bytes) return json({ error: 'TOO_LARGE_OR_EMPTY' }, 413);
  if (!matchesDeclaredFileType(bytes, mime)) return json({ error: 'TYPE_MISMATCH' }, 415);

  const sha = createHash('sha256').update(bytes).digest('hex');
  const originalName = (request.headers.get('x-file-name') ?? '').replace(/[\r\n]/g, ' ').split(/[\\/]/).pop()?.trim().slice(0, 180) || `comprobante.${extension}`;
  const admin = createAdminClient();
  // Ownership and state are checked before any bytes are stored.
  const { data: loan } = await admin.from('pisao_loans').select('id, status').eq('id', id).eq('user_id', user.id).maybeSingle();
  if (!loan) return json({ error: 'NOT_FOUND' }, 404);
  if (loan.status !== 'AWAITING_PAYMENT' && loan.status !== 'PAYMENT_SUBMITTED') return json({ error: 'STATE_INVALID' }, 409);

  const storagePath = `${user.id}/pisao-loans/${id}/${sha}.${extension}`;
  const { error: uploadError } = await admin.storage.from('payment-proofs').upload(storagePath, bytes, { contentType: mime, upsert: false });
  const created = !uploadError;
  if (uploadError && !/already exists|duplicate/i.test(uploadError.message)) return json({ error: 'UPLOAD_FAILED' }, 400);

  const { data, error } = await admin.rpc('attach_pisao_loan_proof_server', {
    p_user_id: user.id, p_loan_id: id, p_storage_path: storagePath, p_sha256: sha, p_mime: mime, p_original_name: originalName,
  });
  if (error) {
    if (created) await admin.storage.from('payment-proofs').remove([storagePath]);
    for (const [code, status, key] of [['PISAO_PROOF_DUPLICATE', 409, 'PROOF_DUPLICATE'], ['PISAO_EXPIRED', 410, 'EXPIRED'], ['PISAO_STATE_INVALID', 409, 'STATE_INVALID'], ['PISAO_NOT_FOUND', 404, 'NOT_FOUND']] as const) {
      if (error.message.includes(code)) return json({ error: key }, status);
    }
    return json({ error: 'UNAVAILABLE' }, 503);
  }
  // Since 0187 an expired request is returned (not raised) so the EXPIRED transition persists. Handle both shapes.
  if (data?.error === 'PISAO_EXPIRED') {
    if (created) await admin.storage.from('payment-proofs').remove([storagePath]);
    return json({ error: 'EXPIRED' }, 410);
  }
  return json({ ok: true, result: data }, 202);
}

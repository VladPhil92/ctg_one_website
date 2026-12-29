import { createHash, randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

import { sameOrigin } from '@/lib/auth/account-security';
import { VANTAGE_DOCUMENT_KINDS, type VantageDocumentKind } from '@/lib/credit/vantage-credit';
import { consumeAuthenticatedRateLimit } from '@/lib/security/api-rate-limit';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const BUCKET = 'vantage-credit-documents';
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MIME_EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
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
    if (total > MAX_FILE_BYTES) { await reader.cancel('document exceeds 8 MB'); return null; }
    chunks.push(Buffer.from(value));
  }
  return total === 0 ? null : Buffer.concat(chunks, total);
}

const ERRORS: Array<[string, number, string]> = [
  ['VANTAGE_DISABLED', 409, 'DISABLED'], ['VANTAGE_KYC_REQUIRED', 403, 'KYC_REQUIRED'],
  ['VANTAGE_OPEN_REQUEST', 409, 'OPEN_REQUEST'], ['VANTAGE_REQUEST_INVALID', 400, 'INVALID_REQUEST'],
];

/** Sube un documento obligatorio de la solicitud (cédula ambos lados, 3 desprendibles). Privado; se liga a la solicitud al enviarla. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return json({ error: 'UNAUTHENTICATED' }, 401);
  const rate = await consumeAuthenticatedRateLimit(client, 'investment.payment-proof');
  if (!rate.allowed) return json({ error: 'RATE_LIMITED' }, 429);

  const kind = request.headers.get('x-document-kind') as VantageDocumentKind | null;
  if (!kind || !VANTAGE_DOCUMENT_KINDS.includes(kind)) return json({ error: 'INVALID_REQUEST' }, 400);
  const mime = (request.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
  const extension = MIME_EXTENSIONS[mime];
  if (!extension) return json({ error: 'UNSUPPORTED_TYPE' }, 415);
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_FILE_BYTES) return json({ error: 'TOO_LARGE' }, 413);
  const bytes = await readBoundedBody(request);
  if (!bytes) return json({ error: 'TOO_LARGE_OR_EMPTY' }, 413);
  if (!matchesDeclaredFileType(bytes, mime)) return json({ error: 'TYPE_MISMATCH' }, 415);

  const sha = createHash('sha256').update(bytes).digest('hex');
  const originalName = (request.headers.get('x-file-name') ?? '').replace(/[\r\n]/g, ' ').split(/[\\/]/).pop()?.trim().slice(0, 180) || `${kind.toLowerCase()}.${extension}`;
  const admin = createAdminClient();
  // Cada subida tiene su propio objeto (id aleatorio): borrar el archivo de una solicitud nunca toca el de otra.
  const storagePath = `${user.id}/${kind}/${sha}-${randomUUID()}.${extension}`;
  const { error: uploadError } = await admin.storage.from(BUCKET).upload(storagePath, bytes, { contentType: mime, upsert: false });
  if (uploadError) return json({ error: 'UPLOAD_FAILED' }, 400);

  const { data, error } = await admin.rpc('vantage_credit_attach_document_server', {
    p_user_id: user.id, p_kind: kind, p_storage_path: storagePath, p_sha256: sha, p_mime: mime, p_size_bytes: bytes.length, p_original_name: originalName,
  });
  if (error) {
    await admin.storage.from(BUCKET).remove([storagePath]);
    for (const [code, status, key] of ERRORS) if (error.message.includes(code)) return json({ error: key }, status);
    return json({ error: 'UNAVAILABLE' }, 503);
  }
  if (data?.replacedPath) await admin.storage.from(BUCKET).remove([data.replacedPath]);
  return json({ ok: true, kind }, 201);
}

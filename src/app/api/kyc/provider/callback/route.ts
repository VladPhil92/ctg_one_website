import { z } from 'zod';
import { providerConfig } from '@/lib/kyc/provider-bridge';
import { verifyProviderMessage } from '@/lib/kyc/provider-signature.mjs';
import { createAdminClient } from '@/lib/supabase/server';
import { recoveryJson } from '@/lib/auth/identity-recovery';

export const runtime = 'nodejs';
const schema = z.object({
  session_id: z.string().uuid(), event_id: z.string().uuid(),
  result: z.enum(['verified','review','failed']), document_kind: z.enum(['CO_CC','PASSPORT']),
  authenticity: z.boolean(), liveness: z.boolean(), holder_match: z.boolean(),
}).strict();

export async function POST(request: Request) {
  const config = providerConfig();
  if (!config) return recoveryJson({ error: 'No disponible.' }, 503);
  const reader = request.body?.getReader();
  if (!reader) return recoveryJson({ error: 'Solicitud inválida.' }, 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); return recoveryJson({ error: 'Solicitud inválida.' }, 413); }
      chunks.push(value);
    }
  } catch { return recoveryJson({ error: 'Solicitud inválida.' }, 400); }
  const body = Buffer.concat(chunks);
  if (!verifyProviderMessage(config.secret, request.headers.get('x-ctg-timestamp'),
      request.headers.get('x-ctg-signature'), body)) return recoveryJson({ error: 'Firma inválida.' }, 401);
  let parsed: unknown;
  try { parsed = JSON.parse(body.toString('utf8')); } catch { return recoveryJson({ error: 'Solicitud inválida.' }, 400); }
  const input = schema.safeParse(parsed);
  if (!input.success) return recoveryJson({ error: 'Solicitud inválida.' }, 400);
  const v = input.data;
  const { error } = await createAdminClient().rpc('finish_kyc_provider_server', {
    p_session: v.session_id, p_event: v.event_id, p_result: v.result, p_kind: v.document_kind,
    p_authenticity: v.authenticity, p_liveness: v.liveness, p_holder_match: v.holder_match,
  });
  if (error) {
    const rejected = ['UNKNOWN_SESSION','SESSION_CLOSED','INVALID_RESULT'].includes(error.message) || error.code === '23505';
    return recoveryJson({ error: rejected ? 'Resultado rechazado.' : 'Intenta nuevamente.' }, rejected ? 409 : 503);
  }
  return recoveryJson({ received: true });
}


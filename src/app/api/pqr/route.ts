import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { PQR_PRIVACY_NOTICE_VERSION, pqrCreateSchema } from '@/lib/pqr/pqr';
import { newAccessCode, sha256Hex, sourceHash } from '@/lib/pqr/pqr-server';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

// Public intake. Anyone may file; signed-in users are linked to their account. The service role never reaches the browser.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'Origen no autorizado.' }, 403);
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'El canal no está disponible. Escríbenos por la página de contacto.' }, 503);
  const raw = await request.text();
  if (raw.length > 12_000) return json({ error: 'Solicitud demasiado grande.' }, 413);
  let body: unknown = null;
  try { body = JSON.parse(raw); } catch { body = null; }
  const parsed = pqrCreateSchema.safeParse(body);
  if (!parsed.success) return json({ error: 'Revisa los campos del formulario.' }, 400);
  const input = parsed.data;
  if (input.website) return json({ error: 'Solicitud inválida.' }, 400);

  let userId: string | null = null;
  try {
    const { data: { user } } = await (await createClient()).auth.getUser();
    userId = user?.id ?? null;
  } catch { userId = null; }

  const accessCode = newAccessCode();
  const { data, error } = await createAdminClient().rpc('create_pqr_case_server', {
    p_kind: input.kind, p_area: input.area, p_subject: input.subject, p_description: input.description,
    p_contact_name: input.contactName, p_contact_email: input.contactEmail, p_user_id: userId,
    p_privacy_notice_version: PQR_PRIVACY_NOTICE_VERSION, p_access_code_hash: sha256Hex(accessCode), p_source_hash: sourceHash(request),
  });
  if (error?.message?.includes('PQR_RATE_LIMIT')) return json({ error: 'Has enviado muchas solicitudes. Inténtalo más tarde.' }, 429);
  if (error || typeof data !== 'string') return json({ error: 'No se pudo registrar la solicitud.' }, 503);
  // The access code is shown once and only its hash is stored: if it is lost the requester must contact us.
  return json({ radicado: data, accessCode }, 201);
}

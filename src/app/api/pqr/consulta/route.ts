import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { pqrLookupSchema } from '@/lib/pqr/pqr';
import { sha256Hex } from '@/lib/pqr/pqr-server';
import { createAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'Origen no autorizado.' }, 403);
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Consulta no disponible.' }, 503);
  let body: unknown = null;
  try { body = JSON.parse(await request.text()); } catch { body = null; }
  const parsed = pqrLookupSchema.safeParse(body);
  if (!parsed.success) return json({ error: 'Radicado o código inválido.' }, 400);
  const { data, error } = await createAdminClient().rpc('lookup_pqr_case_server', {
    p_radicado: parsed.data.radicado, p_access_code_hash: sha256Hex(parsed.data.accessCode),
  });
  if (error) return json({ error: 'Consulta no disponible.' }, 503);
  // Same answer for "no such radicado" and "wrong code": a radicado alone reveals nothing.
  if (!data) return json({ error: 'No encontramos una solicitud con esos datos.' }, 404);
  return json({ case: data });
}

import { z } from 'zod';
import { sameOrigin, verifiedAccount } from '@/lib/auth/account-security';
import { recoveryBody, recoveryJson } from '@/lib/auth/identity-recovery';
import { createAdminClient } from '@/lib/supabase/server';

export async function GET() {
  const account = await verifiedAccount(false);
  if (!account) return recoveryJson({ error: 'Inicia sesión y confirma tu correo.' }, 401);
  const { data, error } = await createAdminClient().rpc('get_identity_recovery_server', { p_user: account.user.id });
  if (error) return recoveryJson({ error: 'No se pudo consultar la solicitud.' }, 503);
  return recoveryJson({ request: data?.[0] ?? null });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return recoveryJson({ error: 'Origen no autorizado.' }, 403);
  const account = await verifiedAccount(false);
  if (!account) return recoveryJson({ error: 'Inicia sesión y confirma tu correo.' }, 401);
  const input = z.object({ reason: z.enum(['lost_email','duplicate_identity','other']) }).strict()
    .safeParse(await recoveryBody(request));
  if (!input.success) return recoveryJson({ error: 'Solicitud inválida.' }, 400);
  const { data, error } = await createAdminClient().rpc('request_identity_recovery_server', {
    p_user: account.user.id, p_reason: input.data.reason,
  });
  if (error?.message === 'RECOVERY_RATE_LIMIT') return recoveryJson({ error: 'Inténtalo nuevamente después de 24 horas.' }, 429);
  if (error) return recoveryJson({ error: 'No se pudo registrar la solicitud.' }, 503);
  return recoveryJson({ request: data?.[0] ?? null });
}

import { z } from 'zod';
import { sameOrigin, verifiedAccount } from '@/lib/auth/account-security';
import { recoveryBody, recoveryJson } from '@/lib/auth/identity-recovery';
import { createAdminClient } from '@/lib/supabase/server';
import { providerConfig, startProviderSession } from '@/lib/kyc/provider-bridge';

export const runtime = 'nodejs';

export async function GET() {
  const account = await verifiedAccount(false);
  if (!account) return recoveryJson({ error: 'Inicia sesión y confirma tu correo.' }, 401);
  const config = providerConfig();
  const { data, error } = await createAdminClient().rpc('get_kyc_provider_server', { p_user: account.user.id });
  if (error) return recoveryJson({ error: 'No se pudo consultar el estado.' }, 503);
  return recoveryJson({ available: !!config, provider: config?.name, privacyUrl: config?.privacyUrl, session: data?.[0] ?? null });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return recoveryJson({ error: 'Origen no autorizado.' }, 403);
  const account = await verifiedAccount(false);
  if (!account) return recoveryJson({ error: 'Inicia sesión y confirma tu correo.' }, 401);
  const config = providerConfig();
  if (!config) return recoveryJson({ error: 'La verificación automática no está disponible.' }, 503);
  const input = z.object({ consent: z.literal(true) }).strict().safeParse(await recoveryBody(request));
  if (!input.success) return recoveryJson({ error: 'Se requiere autorización expresa.' }, 400);
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('reserve_kyc_provider_server', { p_user: account.user.id, p_consent: true });
  if (error?.message === 'PROVIDER_RATE_LIMIT') return recoveryJson({ error: 'Inténtalo después de 24 horas.' }, 429);
  if (error?.message === 'PROVIDER_PENDING') return recoveryJson({ error: 'Ya existe una verificación pendiente. Espera su resultado o vencimiento.' }, 409);
  const session = data?.[0]?.session_id;
  if (error || typeof session !== 'string') return recoveryJson({ error: 'No se pudo iniciar la verificación.' }, 503);
  try {
    const url = await startProviderSession(config, session);
    return recoveryJson({ url });
  } catch {
    await admin.rpc('fail_kyc_provider_server', { p_session: session, p_user: account.user.id });
    return recoveryJson({ error: 'El proveedor no está disponible. Puedes usar la revisión manual.' }, 503);
  }
}


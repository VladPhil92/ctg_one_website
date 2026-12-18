import { identityRecoveryReviewer, recoveryJson } from '@/lib/auth/identity-recovery';
import { createAdminClient } from '@/lib/supabase/server';

import { providerReleaseStatus } from '@/lib/kyc/provider-bridge';

export const dynamic = 'force-dynamic';

export async function GET() {
  const account = await identityRecoveryReviewer();
  if (!account) return recoveryJson({ error: 'Se requiere un rol autorizado y segundo factor activo.' }, 403);
  const { data, error } = await createAdminClient().rpc('kyc_operational_readiness_server', { p_actor: account.user.id });
  if (error) return recoveryJson({ error: 'No se pudo consultar el estado operativo.' }, 503);
  return recoveryJson({ readiness: { ...data, provider_release: providerReleaseStatus() } });
}


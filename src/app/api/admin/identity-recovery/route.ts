import { z } from 'zod';
import { sameOrigin } from '@/lib/auth/account-security';
import { identityRecoveryReviewer, recoveryBody, recoveryJson } from '@/lib/auth/identity-recovery';
import { createAdminClient } from '@/lib/supabase/server';

export async function GET() {
  const account = await identityRecoveryReviewer();
  if (!account) return recoveryJson({ error: 'Se requiere un rol autorizado y segundo factor activo.' }, 403);
  const admin = createAdminClient();
  const [queue, summary] = await Promise.all([
    admin.rpc('list_identity_recovery_server', { p_actor: account.user.id }),
    admin.rpc('identity_risk_summary_server', { p_actor: account.user.id }),
  ]);
  if (queue.error || summary.error) return recoveryJson({ error: 'No se pudo consultar la revisión.' }, 503);
  return recoveryJson({ requests: queue.data, summary: summary.data });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return recoveryJson({ error: 'Origen no autorizado.' }, 403);
  const account = await identityRecoveryReviewer();
  if (!account) return recoveryJson({ error: 'Se requiere un rol autorizado y segundo factor activo.' }, 403);
  const input = z.object({
    id: z.string().uuid(),
    action: z.enum(['start','recovery_guidance','unable_to_verify','resolved_externally']),
  }).strict().safeParse(await recoveryBody(request));
  if (!input.success) return recoveryJson({ error: 'Solicitud inválida.' }, 400);
  const { error } = await createAdminClient().rpc('transition_identity_recovery_server', {
    p_actor: account.user.id, p_id: input.data.id, p_action: input.data.action,
  });
  if (error) return recoveryJson({ error: 'No se pudo cambiar el estado. Actualiza la cola.' }, 409);
  return recoveryJson({ ok: true });
}

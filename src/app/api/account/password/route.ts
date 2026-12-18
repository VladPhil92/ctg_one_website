import { z } from 'zod';
import { strongPasswordSchema } from '@/lib/auth/client-policy';
import { sameOrigin, verifiedAccount, reauthenticate, securityResponse } from '@/lib/auth/account-security';

const schema = z.object({ currentPassword: z.string().min(1).max(1024), password: strongPasswordSchema.max(1024) });
export async function POST(request: Request) {
  if (!sameOrigin(request)) return securityResponse('invalid_origin', 403);
  const account = await verifiedAccount();
  if (!account) return securityResponse('authentication_required', 403);
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success || input.data.currentPassword === input.data.password) return securityResponse('invalid_password', 400);
  const fresh = await reauthenticate(account.user.email!, account.user.id, input.data.currentPassword);
  if (!fresh) return securityResponse('reauthentication_failed', 401);
  await fresh.auth.signOut({ scope: 'local' });
  // Preserve the browser session's AAL2 assurance when MFA is enabled.
  const { error } = await account.client.auth.updateUser({ password: input.data.password });
  if (error) {
    return securityResponse('password_update_failed', 400);
  }
  await account.client.auth.signOut({ scope: 'global' });
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}

import { cookies } from 'next/headers';
import { z } from 'zod';
import { strongPasswordSchema } from '@/lib/auth/client-policy';
import { recoveryCookie, validRecovery } from '@/lib/auth/recovery-proof';
import { sameOrigin, verifiedAccount, securityResponse } from '@/lib/auth/account-security';

async function recoveryAccount() {
  const account = await verifiedAccount(false);
  const proof = (await cookies()).get(recoveryCookie)?.value;
  return account && validRecovery(proof, account.user.id) ? account : null;
}

export async function GET() {
  const account = await recoveryAccount();
  const assured = account ? await verifiedAccount() : null;
  return Response.json({ valid: Boolean(assured), mfaRequired: Boolean(account && !assured) }, { headers: { 'Cache-Control': 'no-store' } });
}
export async function POST(request: Request) {
  if (!sameOrigin(request)) return securityResponse('invalid_origin', 403);
  const account = await recoveryAccount();
  if (!account) return securityResponse('invalid_recovery', 403);
  if (!await verifiedAccount()) return securityResponse('mfa_required', 403);
  const input = z.object({ password: strongPasswordSchema.max(1024) }).safeParse(await request.json().catch(() => null));
  if (!input.success) return securityResponse('invalid_password', 400);
  const { error } = await account.client.auth.updateUser({ password: input.data.password });
  if (error) return securityResponse('password_update_failed', 400);
  await account.client.auth.signOut({ scope: 'global' });
  (await cookies()).delete(recoveryCookie);
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}

import { z } from 'zod';
import { cookies } from 'next/headers';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { sameOrigin, securityResponse } from '@/lib/auth/account-security';
import { normalizeEmail } from '@/lib/auth/client-policy';
import { recoveryCookie, signRecovery } from '@/lib/auth/recovery-proof';

const verification = z.union([
  z.object({ tokenHash: z.string().regex(/^[A-Za-z0-9_-]{32,160}$/) }).strict(),
  z.object({ email: z.string().trim().max(254).email(), token: z.string().regex(/^\d{6}$/) }).strict(),
]);

// Do not exchange recovery credentials on a GET: mail security scanners may
// open links. Only the explicit same-origin confirmation may consume the token.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return securityResponse('invalid_origin', 403);
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return securityResponse('recovery_unavailable', 503);
  }
  const input = verification.safeParse(await request.json().catch(() => null));
  if (!input.success) return securityResponse('invalid_recovery', 400);

  const supabase = await createClient();
  const credentials = 'tokenHash' in input.data
    ? { token_hash: input.data.tokenHash, type: 'recovery' as const }
    : { email: normalizeEmail(input.data.email), token: input.data.token, type: 'recovery' as const };
  const { data, error } = await supabase.auth.verifyOtp(credentials);
  if (error) return securityResponse('invalid_recovery', error.status === 429 ? 429 : 403);
  if (!data.session || !data.user?.email_confirmed_at) {
    if (data.session) await supabase.auth.signOut({ scope: 'local' });
    return securityResponse('invalid_recovery', 403);
  }

  const proof = signRecovery(data.user.id);
  if (!proof) {
    await supabase.auth.signOut({ scope: 'local' });
    return securityResponse('recovery_unavailable', 503);
  }
  (await cookies()).set(recoveryCookie, proof, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
    path: '/', maxAge: 600,
  });
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}

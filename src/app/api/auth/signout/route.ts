import { cookies } from 'next/headers';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { sameOrigin, securityResponse } from '@/lib/auth/account-security';
import { isProjectAuthCookie } from '@/lib/auth/signout-cookies';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return securityResponse('invalid_origin', 403);
  if (!isSupabaseConfigured) return securityResponse('unavailable', 503);

  // Clear only this project's SSR authentication cookies, including chunks.
  // Local browser logout must remain possible if the remote revoke fails.
  const projectRef = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0];
  const cookieStore = await cookies();
  let revoked = false;
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    revoked = !error;
  } catch {
    // The browser session is still removed below.
  }
  for (const cookie of cookieStore.getAll()) {
    if (isProjectAuthCookie(cookie.name, projectRef)) {
      cookieStore.set(cookie.name, '', { path: '/', maxAge: 0, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    }
  }
  return Response.json({ ok: true, remoteRevocationConfirmed: revoked }, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

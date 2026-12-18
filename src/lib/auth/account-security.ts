import 'server-only';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const allowed = new Set(['https://ctgone.com']);
    if (process.env.NEXT_PUBLIC_SITE_URL) allowed.add(new URL(process.env.NEXT_PUBLIC_SITE_URL).origin);
    if (process.env.NODE_ENV !== 'production') allowed.add(new URL(request.url).origin);
    return allowed.has(origin);
  } catch { return false; }
}

export async function verifiedAccount(requireMfa = true) {
  if (!isSupabaseConfigured) return null;
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email || !user.email_confirmed_at) return null;
  if (requireMfa) {
    const { data, error: mfaError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (mfaError || !data || (data.nextLevel === 'aal2' && data.currentLevel !== 'aal2')) return null;
  }
  return { client, user };
}

// Use a non-persistent client so reauthentication never changes the browser's identity.
export async function reauthenticate(email: string, userId: string, password: string) {
  const client = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || data.user?.id !== userId || !data.session) {
    if (data.session) await client.auth.signOut({ scope: 'local' });
    return null;
  }
  return client;
}

export function securityResponse(error: string, status: number) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

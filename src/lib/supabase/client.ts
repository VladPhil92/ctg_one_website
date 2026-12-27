// Supabase client for use in Client Components ('use client').
import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import {
  SESSION_SEEN_COOKIE,
  isSessionCookie,
  seenCookieOptions,
  sessionCookieOptions,
} from '@/lib/security/session-policy';

// Lets pages that don't strictly need Supabase (marketing pages, or this
// project before a real project/env vars exist) render normally instead
// of throwing — check this before calling createClient().
export { isSupabaseConfigured } from './configured';

function readCookies() {
  if (typeof document === 'undefined') return [];
  return parseCookieHeader(document.cookie).map(({ name, value }) => ({ name, value: value ?? '' }));
}

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: readCookies,
        setAll(cookiesToSet) {
          if (typeof document === 'undefined') return;
          const current = readCookies();
          const signedIn = current.some(({ name }) => isSessionCookie(name));
          cookiesToSet.forEach(({ name, value, options }) => {
            document.cookie = serializeCookieHeader(name, value, sessionCookieOptions(name, options));
          });
          // A new sign-in starts the clock. Token refreshes are not use (see SessionActivity).
          const writesSession = cookiesToSet.some(({ name, value }) => value && isSessionCookie(name));
          if (writesSession && !signedIn) {
            document.cookie = serializeCookieHeader(SESSION_SEEN_COOKIE, String(Date.now()), seenCookieOptions());
          }
        },
      },
    },
  );
}

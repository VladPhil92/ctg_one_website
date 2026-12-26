// Supabase client for use in Client Components ('use client').
import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import {
  SESSION_SEEN_COOKIE,
  isSessionCookie,
  isSessionFresh,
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
          const seen = current.find(({ name }) => name === SESSION_SEEN_COOKIE)?.value;
          cookiesToSet.forEach(({ name, value, options }) => {
            document.cookie = serializeCookieHeader(name, value, sessionCookieOptions(name, options));
          });
          // A new sign-in starts the clock; refreshing an idle session must not revive it.
          const writesSession = cookiesToSet.some(({ name, value }) => value && isSessionCookie(name));
          if (writesSession && (!signedIn || isSessionFresh(seen))) {
            document.cookie = serializeCookieHeader(SESSION_SEEN_COOKIE, String(Date.now()), seenCookieOptions());
          }
        },
      },
    },
  );
}

'use client';

import { useEffect } from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  SESSION_SEEN_COOKIE,
  isSessionCookie,
  isSessionFresh,
  seenCookieOptions,
} from '@/lib/security/session-policy';
import { serializeCookieHeader } from '@supabase/ssr';

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
const PRIVATE_PATHS = /^\/(dashboard|admin|inversion\/(app|admin)|knowledge)(\/|$)/;

function cookie(name: string) {
  return document.cookie.split('; ').find((entry) => entry.startsWith(`${name}=`))?.slice(name.length + 1);
}

// Only what the person does counts as use: background token refreshes and
// polling must not keep an abandoned tab signed in.
export function SessionActivity() {
  useEffect(() => {
    let lastWrite = 0;
    let ending = false;

    const endIfIdle = async () => {
      const signedIn = document.cookie.split('; ').some((entry) => isSessionCookie(entry.split('=')[0]));
      if (ending || !signedIn || !isSupabaseConfigured || isSessionFresh(cookie(SESSION_SEEN_COOKIE))) return;
      ending = true;
      await createClient().auth.signOut({ scope: 'local' });
      if (PRIVATE_PATHS.test(window.location.pathname)) window.location.assign('/iniciar-sesion');
      ending = false;
    };

    const onActivity = () => {
      // An expired session is ended, never revived.
      if (!isSessionFresh(cookie(SESSION_SEEN_COOKIE))) { void endIfIdle(); return; }
      if (Date.now() - lastWrite < 30_000) return;
      lastWrite = Date.now();
      document.cookie = serializeCookieHeader(SESSION_SEEN_COOKIE, String(lastWrite), seenCookieOptions());
    };

    const check = () => { void endIfIdle(); };
    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, onActivity, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, 60_000);
    check();
    return () => {
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, onActivity, { capture: true }));
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(timer);
    };
  }, []);

  return null;
}

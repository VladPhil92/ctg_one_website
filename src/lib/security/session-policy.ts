// A signed-in session ends when the browser is closed: the cookies that hold it
// carry no expiry. Browsers that restore tabs also restore those cookies, so a
// session additionally ends after a period without use. The last use is kept in
// its own cookie; a session without it (created before this policy) is expired.
export const SESSION_SEEN_COOKIE = 'ctg_session_seen';
export const SESSION_IDLE_LIMIT_MS = 8 * 60 * 60 * 1000;

// The PKCE `-code-verifier` cookie is deliberately excluded: it must survive
// until the user opens the confirmation link from their email.
const SESSION_COOKIE = /^(sb-.+-auth-token(\.\d+)?|nvet_(access|refresh)_token|nvet_role_mode)$/;

export function isSessionCookie(name: string): boolean {
  return SESSION_COOKIE.test(name);
}

export function isSessionFresh(seen: string | undefined, now = Date.now()): boolean {
  const at = Number(seen);
  return Number.isFinite(at) && at > 0 && now - at <= SESSION_IDLE_LIMIT_MS;
}

/** Drops the lifetime of session cookies; deletions (maxAge 0) are kept. */
export function sessionCookieOptions<T extends { maxAge?: number; expires?: Date }>(name: string, options: T): T {
  if (!isSessionCookie(name) || options.maxAge === 0) return options;
  const copy = { ...options };
  delete copy.maxAge;
  delete copy.expires;
  return copy;
}

export function seenCookieOptions() {
  // Same attributes as the Supabase session cookies it accompanies (HSTS covers production).
  return { path: '/', sameSite: 'lax' as const };
}

// Cross-site request forgery guard for every API mutation. It applies only when
// the browser attaches a session cookie: webhooks, server-to-server calls and
// bearer-token clients (wallet and mobile apps) carry no such ambient credential.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const SESSION_COOKIE = /^(sb-.+-auth-token(\.\d+)?|nvet_(access|refresh)_token)$/;

type OriginCheckedRequest = {
  method: string;
  headers: Headers;
  cookies: { getAll(): Array<{ name: string }> };
};

export function isCrossOriginCookieMutation(request: OriginCheckedRequest, siteUrl = process.env.NEXT_PUBLIC_SITE_URL): boolean {
  if (SAFE_METHODS.has(request.method)) return false;
  const origin = request.headers.get('origin');
  // Browsers always send Origin on cross-origin mutations.
  if (origin === null) return false;
  if (!request.cookies.getAll().some(({ name }) => SESSION_COOKIE.test(name))) return false;
  try {
    const url = new URL(origin);
    if (url.host === request.headers.get('host')) return false;
    return !siteUrl || url.origin !== new URL(siteUrl).origin;
  } catch {
    return true;
  }
}

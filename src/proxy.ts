import { SESSION_SEEN_COOKIE, isSessionCookie, isSessionFresh, seenCookieOptions } from '@/lib/security/session-policy';
import { isCrossOriginCookieMutation } from '@/lib/security/request-origin';
import { NextResponse, type NextRequest } from 'next/server';
import { updateSession, handleNvetSession } from '@/lib/supabase/middleware';

function normalizeHost(request: NextRequest) {
  return request.headers.get('host')?.split(':')[0].trim().toLowerCase() ?? '';
}

function handleWorldMakersSubdomain(request: NextRequest) {
  const host = normalizeHost(request);
  const isWorldMakersHost = host === 'worldmakers.ctgone.com' || host === 'www.worldmakers.ctgone.com';

  if (!isWorldMakersHost) {
    return null;
  }

  const pathname = request.nextUrl.pathname;

  // Search-engine infrastructure is host-scoped. Keep CTG One's root sitemap
  // and robots policy separate by routing the branded host to the metadata
  // routes that live inside the World Makers application namespace.
  if (pathname === '/sitemap.xml' || pathname === '/robots.txt') {
    const metadataUrl = request.nextUrl.clone();
    metadataUrl.pathname = `/worldmakers${pathname}`;
    return NextResponse.rewrite(metadataUrl);
  }

  // Authentication is intentionally owned by ctgone.com. Supabase SSR cookies
  // are host-scoped, so player dashboard routes stay on the CTG One auth host
  // rather than broadening auth cookies to every subdomain.
  if (
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/') ||
    pathname === '/account' ||
    pathname.startsWith('/account/')
  ) {
    const dashboardPath = pathname.startsWith('/account')
      ? pathname === '/account'
        ? '/dashboard'
        : `/dashboard${pathname.slice('/account'.length)}`
      : pathname;
    const target = new URL(`https://ctgone.com/worldmakers${dashboardPath}`);
    target.search = request.nextUrl.search;
    return NextResponse.redirect(target, 308);
  }

  // Keep shared/static infrastructure at its canonical path. The proxy matcher
  // already excludes most image/static extensions; these explicit guards keep
  // API and framework traffic out of the branded route namespace as well.
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/images/') ||
    pathname.startsWith('/api/') ||
    pathname === '/favicon.ico'
  ) {
    return null;
  }

  // `/worldmakers/*` remains a valid direct preview namespace on ctgone.com.
  // If such a URL is opened on the dedicated hostname, canonicalize it back to
  // the clean branded path before applying the internal rewrite.
  if (pathname === '/worldmakers' || pathname.startsWith('/worldmakers/')) {
    const canonical = request.nextUrl.clone();
    canonical.pathname = pathname === '/worldmakers' ? '/' : pathname.slice('/worldmakers'.length);
    return NextResponse.redirect(canonical, 308);
  }

  const url = request.nextUrl.clone();
  url.pathname = pathname === '/' ? '/worldmakers' : `/worldmakers${pathname}`;
  return NextResponse.rewrite(url);
}

// Ends sessions left unused (see session-policy) before anything reads them.
export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/api/health') return NextResponse.next();
  const sessionNames = request.cookies.getAll().map(({ name }) => name).filter(isSessionCookie);
  const expired = sessionNames.length > 0 && !isSessionFresh(request.cookies.get(SESSION_SEEN_COOKIE)?.value);
  if (expired) sessionNames.forEach(name => request.cookies.delete(name));

  const response = await route(request);

  if (expired) {
    [...sessionNames, SESSION_SEEN_COOKIE].forEach(name => response.cookies.set(name, '', { path: '/', maxAge: 0 }));
  } else if (sessionNames.length > 0 && request.headers.get('sec-fetch-user') === '?1') {
    // A navigation the person started; background requests are not use.
    response.cookies.set(SESSION_SEEN_COOKIE, String(Date.now()), seenCookieOptions());
  }
  return response;
}

async function route(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/') && isCrossOriginCookieMutation(request)) {
    return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }

  // Pause public access while the Learning Center remains preoperational.
  const pathname = request.nextUrl.pathname;
  if (
    normalizeHost(request) === 'valderramalearnigncenter.ctgone.com' ||
    pathname === '/valderrama-learning-center' ||
    pathname.startsWith('/valderrama-learning-center/')
  ) {
    return new NextResponse('Valderrama Learning Center está temporalmente pausado.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  // The World Makers public portal lives inside this Next.js deployment but is
  // served as its own branded property at worldmakers.ctgone.com.
  const worldMakersResponse = handleWorldMakersSubdomain(request);
  if (worldMakersResponse) {
    return worldMakersResponse;
  }

  // Nvet Care's session handling is independent of Supabase (ADR-002) and
  // must run even when Supabase isn't configured in this environment.
  const nvetResponse = await handleNvetSession(request);
  if (nvetResponse) {
    return nvetResponse;
  }

  // Supabase isn't configured yet in every environment (for example,
  // before environment variables are provisioned). No-op rather than
  // returning 500 for every request.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.next();
  }

  return updateSession(request);
}

export const config = {
  matcher: [
    '/valderrama-learning-center/:path*',
    '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|offline.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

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

// Isolated, static, preoperative VLC app on the specifically requested hostname.
// Never route this host through CTG One banking, account or API handlers.
function handleValderramaLearningCenterHost(request: NextRequest) {
  if (normalizeHost(request) !== 'valderramalearnigncenter.ctgone.com') return null;

  const pathname = request.nextUrl.pathname;
  const allowedPaths = new Set([
    '/', '/index.html', '/styles.css', '/robots.txt', '/SECURITY.md',
    '/src/app.js', '/src/data.js', '/src/filters.js', '/src/marketplace.js',
    '/demo/index.html', '/demo/app.js', '/demo/styles.css',
    '/portal/index.html', '/portal/app.js', '/portal/client.js',
    '/portal/config.js', '/portal/styles.css', '/portal/validators.js',
    '/docs/CODIGO_CONDUCTA.md', '/docs/FASE1_INSTALACION.md',
    '/docs/PRIVACIDAD_BORRADOR.md', '/docs/PROTECCION_INFANCIA.md',
    '/docs/REGLAMENTO_INTERNO.md', '/docs/INTEGRACION_CTG_ONE.md',
  ]);

  if (!allowedPaths.has(pathname)) {
    return new NextResponse('Esta ruta no pertenece a Valderrama Learning Center.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const url = request.nextUrl.clone();
  url.pathname = '/valderrama-learning-center' + (pathname === '/' ? '/index.html' : pathname);
  return NextResponse.rewrite(url);
}

export async function proxy(request: NextRequest) {
  // Keep Render's health probe outside branded static routing.
  if (request.nextUrl.pathname === '/api/health') {
    return NextResponse.next();
  }

  const vlcResponse = handleValderramaLearningCenterHost(request);
  if (vlcResponse) return vlcResponse;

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
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

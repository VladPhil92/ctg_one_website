import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  NVET_ACCESS_COOKIE,
  NVET_REFRESH_COOKIE,
  isExpiredOrUnreadable,
  refreshNvetSession,
  setNvetSessionCookies,
} from '@/lib/nvetcareapp/session';

import { sessionCookieOptions } from '@/lib/security/session-policy';
import { ADMIN_MFA_ENROLLMENT_PATH, ADMIN_MFA_REQUIRED_BODY, adminMfaSurface, sessionHasMfa } from '@/lib/auth/admin-mfa';
import { IDENTITY_REVIEW_ROLES, IDENTITY_REVIEW_ROUTE_PREFIXES } from '@/lib/auth/identity-review-access';

type InvestmentRole = 'SUPER_ADMIN'|'FINANCE_ADMIN'|'PRODUCTION_MANAGER'|'INVENTORY_MANAGER'|'SALES_MANAGER'|'AUDITOR'|'PARTICIPANT';

const routeRoles: Array<{ prefix:string; roles:InvestmentRole[] }> = [
  { prefix:'/admin/system-health', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/creditos', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/analytics', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/rewards', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/worldmakers', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/roles', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/pqr', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/aprobaciones', roles:['SUPER_ADMIN','FINANCE_ADMIN'] },
  { prefix:'/admin/finance/crypto-address-pool', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/finance/topup-single-operator', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/finance/withdrawal-policy', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/finance/wallet-withdrawals', roles:['SUPER_ADMIN','FINANCE_ADMIN'] },
  { prefix:'/admin/finance/crypto-topups', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/inversion/solicitudes', roles:['SUPER_ADMIN'] },
  { prefix:'/admin/inversion/mutuos', roles:['SUPER_ADMIN'] },
  ...IDENTITY_REVIEW_ROUTE_PREFIXES.map(prefix => ({ prefix, roles:[...IDENTITY_REVIEW_ROLES] as InvestmentRole[] })),
  { prefix:'/admin/operations/settlement', roles:['SUPER_ADMIN','FINANCE_ADMIN'] },
  { prefix:'/admin/operations/labels', roles:['SUPER_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER'] },
  { prefix:'/admin/operations/scanner', roles:['SUPER_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER','SALES_MANAGER'] },
  { prefix:'/admin/operations/overview', roles:['SUPER_ADMIN','FINANCE_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER','SALES_MANAGER','AUDITOR'] },
  { prefix:'/admin/operations', roles:['SUPER_ADMIN','PRODUCTION_MANAGER'] },
  { prefix:'/inversion/admin/orders', roles:['SUPER_ADMIN','FINANCE_ADMIN'] },
];

// Nvet Care dashboard: its own session cookie, not Supabase (ADR-002).
// Runs independently of Supabase configuration so it isn't skipped when
// Supabase env vars are unset. Excludes /nvetcareapp/iniciar-sesion — a
// sibling of dashboard/, not nested inside it, so this can't intercept the
// sign-in page itself and loop. Returns null when the route isn't a Nvet
// dashboard route, so the caller can fall through to other handling.
export async function handleNvetSession(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  if (!pathname.startsWith('/nvetcareapp/dashboard')) {
    return null;
  }

  const response = NextResponse.next({ request });
  const accessToken = request.cookies.get(NVET_ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(NVET_REFRESH_COOKIE)?.value;

  if (!isExpiredOrUnreadable(accessToken)) {
    return response;
  }

  if (refreshToken) {
    const tokens = await refreshNvetSession(refreshToken);
    if (tokens) {
      setNvetSessionCookies(response, tokens);
      return response;
    }
  }

  const url = request.nextUrl.clone();
  url.pathname = '/nvetcareapp/iniciar-sesion';
  url.searchParams.set('next', pathname);
  return NextResponse.redirect(url);
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, sessionCookieOptions(name, options)));
      },
    },
  });

  const { pathname } = request.nextUrl;

  const { data: { user } } = await supabase.auth.getUser();
  const isDashboardRoute = pathname.startsWith('/dashboard');
  const isAdminRoute = pathname.startsWith('/admin');
  const isKnowledgeRoute = pathname.startsWith('/knowledge');
  const isInvestmentAppRoute = pathname.startsWith('/inversion/app');
  const isInvestmentAdminRoute = pathname.startsWith('/inversion/admin');

  if ((isDashboardRoute || isAdminRoute || isKnowledgeRoute || isInvestmentAppRoute || isInvestmentAdminRoute) && !user) {
    const url = request.nextUrl.clone();
    const returnPath = pathname + request.nextUrl.search;
    url.pathname = '/iniciar-sesion';
    url.search = '';
    url.searchParams.set('next', returnPath);
    return NextResponse.redirect(url);
  }

  // Supabase may return a session when email confirmation is disabled.
  // Require the server-verified email timestamp for protected application routes.
  if (user && !user.email_confirmed_at &&
      (isDashboardRoute || isAdminRoute || isKnowledgeRoute || isInvestmentAppRoute ||
       isInvestmentAdminRoute || pathname.startsWith('/api/'))) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'email_verification_required' }, { status: 403 });
    }
    const url = request.nextUrl.clone();
    url.pathname = '/verificar-correo';
    url.search = '';
    url.searchParams.set('next', pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  if ((isAdminRoute || isInvestmentAdminRoute) && user) {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (profile?.role !== 'admin') {
      const url = request.nextUrl.clone();
      url.pathname = isInvestmentAdminRoute ? '/inversion/app' : '/dashboard';
      return NextResponse.redirect(url);
    }

    const matchedRule = routeRoles.find(rule => pathname === rule.prefix || pathname.startsWith(rule.prefix + '/'));
    if (matchedRule) {
      const { data: investmentProfile } = await supabase
        .from('investment_participant_profiles')
        .select('investment_role')
        .eq('user_id', user.id)
        .maybeSingle();
      const role = investmentProfile?.investment_role as InvestmentRole | undefined;
      if (!role || !matchedRule.roles.includes(role)) {
        const url = request.nextUrl.clone();
        url.pathname = '/admin';
        return NextResponse.redirect(url);
      }
    }
  }

  const mfaSurface = adminMfaSurface(pathname);
  if (mfaSurface === 'page' && user && !(await sessionHasMfa(supabase))) {
    const url = request.nextUrl.clone();
    url.pathname = ADMIN_MFA_ENROLLMENT_PATH;
    url.search = '';
    url.searchParams.set('next', pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  if (mfaSurface === 'api') {
    // Every credential presented must carry AAL2: routes differ in whether they
    // read the cookie session or a bearer token, so neither may be skipped.
    // Requests with no valid credential fall through to the route's own 401.
    let blocked = !!user && !(await sessionHasMfa(supabase));
    const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')?.trim() ?? '')?.[1];
    if (!blocked && bearer) {
      const { data } = await supabase.auth.getUser(bearer);
      blocked = !!data.user && !(await sessionHasMfa(supabase, bearer));
    }
    if (blocked) {
      return NextResponse.json(ADMIN_MFA_REQUIRED_BODY, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
    }
  }

  return response;
}

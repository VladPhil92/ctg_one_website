import { NextRequest, NextResponse } from 'next/server';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { recordFunnelEvent } from '@/lib/analytics/server';
import { ANALYTICS_COOKIE_NAME, isAnalyticsAnonymousId } from '@/lib/analytics/funnel';
import { safeRedirectPath } from '@/lib/security/safe-redirect';
import { recoveryCookie, signRecovery } from '@/lib/auth/recovery-proof';
import { shareOfferings } from '@/lib/investment/share-offerings';

const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const origin = process.env.NEXT_PUBLIC_SITE_URL || requestUrl.origin;
  const code = requestUrl.searchParams.get('code');
  const next = safeRedirectPath(requestUrl.searchParams.get('next'), '/dashboard');

  const invalidRecovery = '/recuperar-contrasena?error=invalid_link';
  if (!isSupabaseConfigured || !code) {
    return NextResponse.redirect(new URL(next === '/restablecer-contrasena' ? invalidRecovery : '/iniciar-sesion?error=auth_callback_invalid', origin));
  }

  const supabase = await createClient();
  const { data: exchange, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(new URL(next === '/restablecer-contrasena' ? invalidRecovery : '/iniciar-sesion?error=auth_callback_failed', origin));
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email_confirmed_at) {
    return NextResponse.redirect(new URL('/verificar-correo', origin));
  }
  if (next === '/restablecer-contrasena') {
    const proof = ('redirectType' in exchange && exchange.redirectType === 'recovery') ? signRecovery(user.id) : null;
    if (!proof) return NextResponse.redirect(new URL('/recuperar-contrasena?error=invalid_link', origin));
    const response = NextResponse.redirect(new URL(next, origin));
    response.cookies.set(recoveryCookie, proof, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
      path: '/', maxAge: 600,
    });
    return response;
  }
  const metadataAnonymousId = user?.user_metadata?.analytics_anonymous_id;
  const cookieAnonymousId = request.cookies.get(ANALYTICS_COOKIE_NAME)?.value;
  const anonymousId = isAnalyticsAnonymousId(metadataAnonymousId)
    ? metadataAnonymousId
    : isAnalyticsAnonymousId(cookieAnonymousId)
      ? cookieAnonymousId
      : crypto.randomUUID();

  // Registration confirmation is the only callback that contributes to this
  // Include known business destinations in the signup funnel. Password
  // recovery redirects elsewhere and must not count as registration.
  const isRegistrationConfirmation =
    next === '/dashboard' ||
    next === '/worldmakers/account' ||
    next === '/worldmakers/dashboard' ||
    shareOfferings.some(offer => next === `/socios/${offer.id}`);
  if (isRegistrationConfirmation && user && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    await Promise.all([
      recordFunnelEvent({
        eventName: 'email_verified',
        anonymousId,
        userId: user.id,
        sourcePath: '/auth/callback',
      }),
      recordFunnelEvent({
        eventName: 'first_login',
        anonymousId,
        userId: user.id,
        sourcePath: '/auth/callback',
      }),
    ]);
  }

  const response = NextResponse.redirect(new URL(next, origin));
  response.cookies.set(ANALYTICS_COOKIE_NAME, anonymousId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
  return response;
}

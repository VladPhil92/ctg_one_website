import { clientIp } from '@/lib/security/client-ip';
import { overLimit } from '@/lib/security/memory-rate-limit';
import { NextResponse, type NextRequest } from 'next/server';
import {
  clearNvetRoleModeCookie,
  getNvetApiUrl,
  markNvetSignIn,
  setNvetSessionCookies,
} from '@/lib/nvetcareapp/session';

const WINDOW_MS = 15 * 60 * 1000;

// Proxies to NestJS POST /auth/login server-side and turns the returned
// access/refresh tokens into httpOnly cookies — the browser never holds
// the bearer token directly. See ADR-002.
export async function POST(request: NextRequest) {
  let body: { email?: string; password?: string; twoFactorCode?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Cuerpo de solicitud inválido' }, { status: 400 });
  }

  const { email, password, twoFactorCode } = body;
  if (!email || !password) {
    return NextResponse.json({ message: 'Correo y contraseña requeridos' }, { status: 400 });
  }

  // Per address, and per address and account, so nobody can lock another person out.
  const ip = clientIp(request) || 'unknown';
  if (overLimit(`nvet-login:${ip}`, 30, WINDOW_MS) || overLimit(`nvet-login:${ip}:${String(email).toLowerCase()}`, 10, WINDOW_MS)) {
    return NextResponse.json({ message: 'Demasiados intentos. Espera unos minutos.' }, { status: 429 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${getNvetApiUrl()}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, twoFactorCode }),
    });
  } catch {
    return NextResponse.json({ message: 'No se pudo contactar el servicio de New Vets Care App' }, { status: 502 });
  }

  const data = await upstream.json().catch(() => null);
  if (!upstream.ok || !data?.accessToken || !data?.refreshToken) {
    return NextResponse.json(data ?? { message: 'Error de autenticación' }, { status: upstream.status || 401 });
  }

  const response = NextResponse.json({
    user: data.user,
    requiresEmailVerification: data.requiresEmailVerification,
  });
  setNvetSessionCookies(response, { accessToken: data.accessToken, refreshToken: data.refreshToken });
  markNvetSignIn(response);
  clearNvetRoleModeCookie(response);
  return response;
}

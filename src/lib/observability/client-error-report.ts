// Minimal, first-party client error report contract.
//
// Privacy by construction: a report carries only a coarse error class, a safe
// error name, Next.js' opaque digest and a normalized route template. It never
// carries the error message, stack, user id, e-mail, query string, amounts or
// any identifier. Nothing is sent to a third party.

export const CLIENT_ERROR_REPORT_ENDPOINT = '/api/observability/client-error';
export const CLIENT_ERROR_REPORT_MAX_BYTES = 1024;

export type ClientErrorSurface = 'dashboard' | 'section' | 'global';

export type ClientErrorReport = {
  surface: ClientErrorSurface;
  errorName: string;
  digest: string | null;
  route: string;
};

const SAFE_TOKEN = /^[A-Za-z0-9_.:-]{1,64}$/;
const SURFACES: readonly ClientErrorSurface[] = ['dashboard', 'section', 'global'];

export function normalizeReportRoute(pathname: unknown): string {
  if (typeof pathname !== 'string') return '/';
  const path = pathname.split(/[?#]/)[0] ?? '/';
  const segments = path
    .split('/')
    .filter(Boolean)
    .slice(0, 6)
    .map((segment) => {
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment)) return ':id';
      if (/^\d+$/.test(segment)) return ':n';
      return /^[a-z0-9-]{1,40}$/i.test(segment) ? segment.toLowerCase() : ':x';
    });
  return `/${segments.join('/')}`;
}

export function buildClientErrorReport(error: unknown, surface: ClientErrorSurface, pathname: string): ClientErrorReport {
  const candidate = error && typeof error === 'object' ? error as { name?: unknown; digest?: unknown } : {};
  const errorName = typeof candidate.name === 'string' && SAFE_TOKEN.test(candidate.name) ? candidate.name : 'Error';
  const digest = typeof candidate.digest === 'string' && SAFE_TOKEN.test(candidate.digest) ? candidate.digest : null;
  return { surface, errorName, digest, route: normalizeReportRoute(pathname) };
}

export function parseClientErrorReport(value: unknown): ClientErrorReport | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const allowed = new Set(['surface', 'errorName', 'digest', 'route']);
  if (Object.keys(input).some((key) => !allowed.has(key))) return null;
  if (!SURFACES.includes(input.surface as ClientErrorSurface)) return null;
  if (typeof input.errorName !== 'string' || !SAFE_TOKEN.test(input.errorName)) return null;
  if (input.digest !== null && (typeof input.digest !== 'string' || !SAFE_TOKEN.test(input.digest))) return null;
  if (typeof input.route !== 'string' || input.route !== normalizeReportRoute(input.route)) return null;
  return {
    surface: input.surface as ClientErrorSurface,
    errorName: input.errorName,
    digest: input.digest as string | null,
    route: input.route,
  };
}

/** Off by default. Enabled only with NEXT_PUBLIC_CLIENT_ERROR_REPORTING=1. */
export function reportClientError(report: ClientErrorReport): void {
  if (process.env.NEXT_PUBLIC_CLIENT_ERROR_REPORTING !== '1') return;
  if (typeof window === 'undefined') return;
  try {
    const body = JSON.stringify(report);
    if (body.length > CLIENT_ERROR_REPORT_MAX_BYTES) return;
    void fetch(CLIENT_ERROR_REPORT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // Reporting must never throw inside an error boundary.
  }
}

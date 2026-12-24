/**
 * Single policy for which surfaces require a second factor (AAL2).
 * The proxy enforces it for every request, admin guards repeat it next to the
 * role check, and migration 0197 enforces it again inside PostgreSQL.
 */
const ADMIN_PAGE_PREFIXES = [
  '/admin',
  '/inversion/admin',
  '/dashboard/educacion/operaciones',
  '/dashboard/educacion/instructor',
];

const ADMIN_API_PREFIXES = ['/api/admin', '/api/investment/admin', '/api/knowledge/admin'];

// Where an administrator without MFA can still enrol or complete the challenge.
const PAGE_EXEMPTIONS = ['/admin/security/mfa'];
// Enforces AAL2 itself, with its own step-up codes and security journal.
const API_EXEMPTIONS = ['/api/investment/admin/financial-control'];

export const ADMIN_MFA_ENROLLMENT_PATH = '/dashboard/seguridad/mfa';
export const ADMIN_MFA_REQUIRED_BODY = {
  error: 'Esta acción de administración exige verificación en dos pasos (MFA): actívala o ingresa de nuevo con tu código en /dashboard/seguridad/mfa.',
  code: 'MFA_REQUIRED',
} as const;

const matches = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
const within = (pathname: string, prefixes: string[]) => prefixes.some(prefix => matches(pathname, prefix));

export function adminMfaSurface(pathname: string): 'page' | 'api' | null {
  if (within(pathname, ADMIN_API_PREFIXES)) return within(pathname, API_EXEMPTIONS) ? null : 'api';
  if (within(pathname, ADMIN_PAGE_PREFIXES)) return within(pathname, PAGE_EXEMPTIONS) ? null : 'page';
  return null;
}

type AssuranceClient = {
  auth: { mfa: { getAuthenticatorAssuranceLevel(jwt?: string): Promise<{ data: { currentLevel: string | null } | null; error: unknown }> } };
};

/** Fail closed: an unreadable assurance level counts as no second factor. */
export async function sessionHasMfa(client: AssuranceClient, jwt?: string): Promise<boolean> {
  const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel(jwt);
  return !error && data?.currentLevel === 'aal2';
}

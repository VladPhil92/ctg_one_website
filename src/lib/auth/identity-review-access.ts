// Who may open the user directory, KYC queue and deposits, and review KYC.
// Owner decision (2026-12-17): only Finance and Audit roles; SUPER_ADMIN keeps
// access as on every other administrative surface. This is the single source for
// the middleware gate, the admin menu and the KYC review endpoints.
export const IDENTITY_REVIEW_ROLES = ['SUPER_ADMIN', 'FINANCE_ADMIN', 'AUDITOR'] as const;

export const IDENTITY_REVIEW_ROUTE_PREFIXES = ['/admin/usuarios', '/admin/kyc', '/admin/depositos'] as const;

export function canAccessIdentityReview(investmentRole: unknown): boolean {
  return typeof investmentRole === 'string'
    && (IDENTITY_REVIEW_ROLES as readonly string[]).includes(investmentRole);
}

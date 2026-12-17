// Navigation policy only. Protected pages and RPCs must independently authorize
// the authenticated actor; no client flag can grant or change a role.
export type DashboardAdminEntry = 'admin' | 'superadmin' | null;

export function resolveDashboardAdminEntry(globalRole: unknown, investmentRole: unknown): DashboardAdminEntry {
  if (globalRole !== 'admin') return null;
  return investmentRole === 'SUPER_ADMIN' ? 'superadmin' : 'admin';
}

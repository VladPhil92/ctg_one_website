export type DashboardPreferences = {
  version: 1;
  locale: 'es' | 'en' | null;
  density: 'comfortable' | 'compact';
  notificationPreview: boolean;
  // Email notices about investment interest requests. Opt-out only; the email
  // worker skips users who set this to false. Never used for authorization.
  emailInterestNotices: boolean;
};

export const DEFAULT_DASHBOARD_PREFERENCES: DashboardPreferences = {
  version: 1, locale: null, density: 'comfortable', notificationPreview: true,
  emailInterestNotices: true,
};

export function isDashboardPreferences(value: unknown): value is DashboardPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as DashboardPreferences;
  const keys = Object.keys(p);
  // Preferences stored before emailInterestNotices existed have four keys.
  const knownKeys = keys.length === 4 || (keys.length === 5 && typeof p.emailInterestNotices === 'boolean');
  return knownKeys && p.version === 1 &&
    (p.locale === null || p.locale === 'es' || p.locale === 'en') &&
    (p.density === 'comfortable' || p.density === 'compact') && typeof p.notificationPreview === 'boolean';
}

export function readDashboardPreferences(metadata: unknown): DashboardPreferences {
  const value = metadata && typeof metadata === 'object'
    ? (metadata as Record<string, unknown>).dashboard_preferences : null;
  return isDashboardPreferences(value)
    ? { ...DEFAULT_DASHBOARD_PREFERENCES, ...value }
    : { ...DEFAULT_DASHBOARD_PREFERENCES };
}

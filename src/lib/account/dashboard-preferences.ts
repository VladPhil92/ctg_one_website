export type DashboardPreferences = {
  version: 1;
  locale: 'es' | 'en' | null;
  density: 'comfortable' | 'compact';
  notificationPreview: boolean;
};

export const DEFAULT_DASHBOARD_PREFERENCES: DashboardPreferences = {
  version: 1, locale: null, density: 'comfortable', notificationPreview: true,
};

export function isDashboardPreferences(value: unknown): value is DashboardPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as DashboardPreferences;
  return Object.keys(p).length === 4 && p.version === 1 &&
    (p.locale === null || p.locale === 'es' || p.locale === 'en') &&
    (p.density === 'comfortable' || p.density === 'compact') && typeof p.notificationPreview === 'boolean';
}

export function readDashboardPreferences(metadata: unknown): DashboardPreferences {
  const value = metadata && typeof metadata === 'object'
    ? (metadata as Record<string, unknown>).dashboard_preferences : null;
  return isDashboardPreferences(value) ? { ...value } : { ...DEFAULT_DASHBOARD_PREFERENCES };
}

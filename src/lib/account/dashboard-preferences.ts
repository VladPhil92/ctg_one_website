export const DASHBOARD_TIME_ZONES = ['America/Bogota', 'America/Mexico_City', 'America/New_York', 'America/Los_Angeles', 'Europe/Madrid', 'UTC'] as const;
export type DashboardPreferences = {
  language: 'es' | 'en';
  timeZone: typeof DASHBOARD_TIME_ZONES[number];
  density: 'comfortable' | 'compact';
  inbox: 'all' | 'unread';
};
export const DEFAULT_DASHBOARD_PREFERENCES: DashboardPreferences = {
  language: 'es', timeZone: 'America/Bogota', density: 'comfortable', inbox: 'all',
};

// These values affect presentation only. Never use user metadata for authorization.
export function isDashboardPreferences(value: unknown): value is DashboardPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as DashboardPreferences;
  return Object.keys(p).length === 4 && (p.language === 'es' || p.language === 'en') &&
    DASHBOARD_TIME_ZONES.includes(p.timeZone) &&
    (p.density === 'comfortable' || p.density === 'compact') && (p.inbox === 'all' || p.inbox === 'unread');
}

export function readDashboardPreferences(metadata: Record<string, unknown> | undefined) {
  const value = metadata?.dashboard_preferences_v1;
  return isDashboardPreferences(value) ? { preferences: value, configured: true }
    : { preferences: DEFAULT_DASHBOARD_PREFERENCES, configured: false };
}

export function formatDashboardDate(value: string, preferences: DashboardPreferences, withTime = false): string | null {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat(preferences.language === 'es' ? 'es-CO' : 'en-US', {
    timeZone: preferences.timeZone, day: 'numeric', month: 'short', year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } as const : {}),
  }).format(date);
}

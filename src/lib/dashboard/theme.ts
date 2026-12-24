// Preferencia visual local del dashboard. Solo presentación: no se guarda en servidor.
// El diseño por defecto no cambia; «deep» (negro profundo) es opcional por dispositivo.
export const DASHBOARD_THEME_KEY = 'ctg-dashboard-theme';
export type DashboardTheme = 'default' | 'deep';

export function readDashboardTheme(): DashboardTheme {
  try { return window.localStorage.getItem(DASHBOARD_THEME_KEY) === 'deep' ? 'deep' : 'default'; } catch { return 'default'; }
}
export function writeDashboardTheme(theme: DashboardTheme) {
  try {
    if (theme === 'deep') window.localStorage.setItem(DASHBOARD_THEME_KEY, 'deep');
    else window.localStorage.removeItem(DASHBOARD_THEME_KEY);
  } catch { /* almacenamiento no disponible: el cambio aplica solo a esta visita */ }
  applyDashboardTheme(theme);
  window.dispatchEvent(new Event('ctg-dashboard-theme'));
}
export function applyDashboardTheme(theme: DashboardTheme) {
  if (theme === 'deep') document.documentElement.dataset.dashTheme = 'deep';
  else delete document.documentElement.dataset.dashTheme;
}

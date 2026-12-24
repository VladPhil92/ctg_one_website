'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Settings2 } from 'lucide-react';
import styles from '@/components/dashboard/AreaPage.module.css';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useDashboardPreferences } from '@/contexts/DashboardPreferencesContext';
import { readDashboardTheme, writeDashboardTheme, type DashboardTheme } from '@/lib/dashboard/theme';
import { DEFAULT_DASHBOARD_PREFERENCES, type DashboardPreferences } from '@/lib/account/dashboard-preferences';

export default function PreferencesPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();
  const { locale } = useLanguage();
  const t = (es: string, en: string) => locale === 'es' ? es : en;
  const { preferences, status, save, retry } = useDashboardPreferences();
  const [draft, setDraft] = useState<DashboardPreferences>(DEFAULT_DASHBOARD_PREFERENCES);
  const [message, setMessage] = useState<'saved' | 'error' | null>(null);
  const [saving, setSaving] = useState(false);
  const [theme, setTheme] = useState<DashboardTheme>('default');
  useEffect(() => { setTheme(readDashboardTheme()); }, []);
  useEffect(() => { if (!isLoading && !isAuthenticated) router.replace('/iniciar-sesion?next=/dashboard/preferencias'); }, [isLoading, isAuthenticated, router]);
  useEffect(() => { setDraft(preferences); }, [preferences]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setMessage(null);
    try { setMessage(await save(draft) ? 'saved' : 'error'); } finally { setSaving(false); }
  }
  if (isLoading || !isAuthenticated) return null;
  return <main data-no-translate data-area="identity" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-10 text-white sm:px-8`}>
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-2 text-sm text-[rgb(var(--area-rgb))]"><ArrowLeft size={16} />{t('Volver al panel', 'Back to dashboard')}</Link>
      <header className={`${styles.hero} ${styles.rise} my-6 p-6`}><span className={`${styles.heroBadge} mb-3`}><Settings2 size={22} aria-hidden="true" /></span><h1 className="font-outfit text-3xl font-semibold">{t('Preferencias del panel', 'Dashboard preferences')}</h1>
        <p className="mt-2 text-white/65">{t('Personaliza la presentación de tu espacio de cuenta.', 'Customize how your account dashboard is displayed.')}</p></header>
      {status === 'loading' && <p role="status">{t('Cargando preferencias…', 'Loading preferences…')}</p>}
      {status === 'error' && <div role="alert" className="rounded-xl border border-amber-400/30 p-4">{t('No se pudieron cargar las preferencias.', 'Preferences could not be loaded.')} <button onClick={retry} className="underline">{t('Reintentar', 'Retry')}</button></div>}
      {status === 'ready' && <form onSubmit={submit} className={`${styles.card} ${styles.rise} space-y-6 p-5 sm:p-8`}>
        <label className="block text-sm font-medium">{t('Idioma', 'Language')}
          <select value={draft.locale ?? 'system'} onChange={e => { setMessage(null); setDraft({ ...draft, locale: e.target.value === 'system' ? null : e.target.value as 'es' | 'en' }); }} className="mt-2 block min-h-11 w-full rounded-xl border border-white/15 bg-[#191c20] px-3">
            <option value="system">{t('Según el dispositivo', 'Device language')}</option><option value="es">Español</option><option value="en">English</option>
          </select>
        </label>
        <label className="block text-sm font-medium">{t('Espaciado', 'Spacing')}
          <select value={draft.density} onChange={e => { setMessage(null); setDraft({ ...draft, density: e.target.value as DashboardPreferences['density'] }); }} className="mt-2 block min-h-11 w-full rounded-xl border border-white/15 bg-[#191c20] px-3">
            <option value="comfortable">{t('Cómodo', 'Comfortable')}</option><option value="compact">{t('Compacto', 'Compact')}</option>
          </select>
          <span className="mt-2 block text-xs font-normal text-white/60">{t("Compacto reduce los márgenes, el relleno de las tarjetas y los encabezados del panel.", "Compact reduces spacing, card padding and dashboard heading sizes.")}</span>
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={draft.notificationPreview} onChange={e => { setMessage(null); setDraft({ ...draft, notificationPreview: e.target.checked }); }} className="h-5 w-5 accent-[rgb(var(--area-rgb))]" />{t('Mostrar vista previa de notificaciones', 'Show notification preview')}</label>
        <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" checked={draft.emailInterestNotices} onChange={e => { setMessage(null); setDraft({ ...draft, emailInterestNotices: e.target.checked }); }} className="mt-0.5 h-5 w-5 accent-[rgb(var(--area-rgb))]" /><span>{t('Recibir un correo cuando mi solicitud de inversión tenga novedades', 'Email me when my investment request has updates')}<span className="mt-1 block text-xs text-white/60">{t('El correo solo avisa que hay novedades; los detalles se ven dentro de tu cuenta.', 'The email only says there are updates; details stay inside your account.')}</span></span></label>
        <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" checked={theme === 'deep'} onChange={e => { const next = e.target.checked ? 'deep' : 'default'; setTheme(next); writeDashboardTheme(next); }} className="mt-0.5 h-5 w-5 accent-[rgb(var(--area-rgb))]" /><span>{t('Negro profundo', 'Deep black')}<span className="mt-1 block text-xs text-white/60">{t('Fondos más oscuros en el panel. Se guarda solo en este dispositivo y se aplica al instante.', 'Darker backgrounds across the dashboard. Saved on this device only and applied instantly.')}</span></span></label>
        <button disabled={saving} className={`${styles.cta} min-h-11 rounded-xl bg-[rgb(var(--area-rgb))] px-5 font-semibold text-[#08111f] disabled:opacity-60`}>{saving ? t('Guardando…', 'Saving…') : t('Guardar preferencias', 'Save preferences')}</button>
        {message && <p role={message === 'error' ? 'alert' : 'status'} className={message === 'error' ? 'text-amber-300' : 'text-emerald-300'}>{message === 'saved' ? t('Preferencias guardadas.', 'Preferences saved.') : t('No se pudieron guardar. Intenta de nuevo.', 'Could not save. Please retry.')}</p>}
      </form>}
    </div>
  </main>;
}

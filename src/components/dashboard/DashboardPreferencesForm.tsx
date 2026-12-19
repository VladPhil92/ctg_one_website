'use client';

import { useEffect, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useDashboardPreferences } from '@/hooks/useDashboardPreferences';
import { useLanguage } from '@/contexts/LanguageContext';
import { DASHBOARD_TIME_ZONES, isDashboardPreferences, type DashboardPreferences } from '@/lib/account/dashboard-preferences';

export function DashboardPreferencesForm({ ownerId }: { ownerId: string }) {
  const loaded = useDashboardPreferences(ownerId);
  const { setLocale } = useLanguage();
  const [draft, setDraft] = useState<DashboardPreferences | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (loaded.status === 'ready') setDraft(loaded.preferences);
  }, [loaded.status, loaded.preferences]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch('/api/dashboard/preferences', {
        method: 'PATCH', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft),
      });
      const data = await response.json();
      if (!response.ok || data.ownerId !== ownerId || !isDashboardPreferences(data.preferences)) throw new Error('Save failed');
      setDraft(data.preferences);
      setLocale(data.preferences.language);
      setMessage('Preferencias guardadas.');
    } catch { setMessage('No se pudieron guardar las preferencias. Inténtalo de nuevo.'); }
    finally { setSaving(false); }
  }

  const field = 'mt-2 min-h-11 w-full rounded-xl border border-white/20 bg-[#101315] px-3 text-white focus-visible:outline-2 focus-visible:outline-[#e3b653]';
  return <section>
    <h1 className="flex items-center gap-3 font-outfit text-3xl font-semibold"><Settings2 className="text-[#e3b653]" /> Preferencias de cuenta</h1>
    <p className="mt-3 text-white/70">Personaliza la presentación de tu espacio CTG One.</p>
    {loaded.status === 'error' && <p role="alert" className="mt-5 text-amber-200">No se pudieron consultar las preferencias. <button type="button" onClick={loaded.refresh} className="underline">Reintentar</button></p>}
    {loaded.status === 'loading' && <p role="status" className="mt-5">Cargando preferencias…</p>}
    {draft && loaded.status === 'ready' && <form onSubmit={save} className="mt-6 space-y-5 rounded-2xl border border-white/10 bg-[#0e1113] p-5 sm:p-7">
      <fieldset disabled={saving} className="space-y-5">
        <label className="block text-sm">Idioma
          <select className={field} value={draft.language} onChange={e => setDraft({ ...draft, language: e.target.value as DashboardPreferences['language'] })}>
            <option value="es">Español</option><option value="en">English</option>
          </select>
        </label>
        <label className="block text-sm">Zona horaria
          <select className={field} value={draft.timeZone} onChange={e => setDraft({ ...draft, timeZone: e.target.value as DashboardPreferences['timeZone'] })}>
            {DASHBOARD_TIME_ZONES.map(zone => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
          </select>
        </label>
        <label className="block text-sm">Espaciado del panel
          <select className={field} value={draft.density} onChange={e => setDraft({ ...draft, density: e.target.value as DashboardPreferences['density'] })}>
            <option value="comfortable">Cómodo</option><option value="compact">Compacto</option>
          </select>
        </label>
        <label className="block text-sm">Vista de notificaciones
          <select className={field} value={draft.inbox} onChange={e => setDraft({ ...draft, inbox: e.target.value as DashboardPreferences['inbox'] })}>
            <option value="all">Todas</option><option value="unread">Solo sin leer</option>
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded-xl bg-[#e3b653] px-5 font-semibold text-[#171207] disabled:opacity-60">{saving ? 'Guardando…' : 'Guardar preferencias'}</button>
      </fieldset>
      <p role="status" className="text-sm text-white/80">{message}</p>
    </form>}
  </section>;
}

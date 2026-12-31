'use client';

import { useRef, useState } from 'react';
import { CheckCircle2, CircleAlert, FileCheck2, LockKeyhole } from 'lucide-react';
import { VantagePilotQuality } from '@/components/admin/VantagePilotQuality';
import { VANTAGE_PREFLIGHT_LABELS, type VantagePreflight } from '@/lib/credit/vantage-integration';

export function VantageIntegrationPreflight({ preflight, disabled, onChanged }: {
  preflight: VantagePreflight | undefined;
  disabled: boolean;
  onChanged: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function prepare() {
    if (!preflight || preflight.state !== 'READY' || !preflight.fingerprint || !confirmed || pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try {
      const res = await fetch('/api/admin/vantage-credit/integration', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: preflight.requestId, expectedVersion: preflight.providerVersion,
          fingerprint: preflight.fingerprint, confirmed: true }),
      });
      if (res.ok) { setConfirmed(false); onChanged(); }
      else if (res.status === 409) {
        setConfirmed(false); setError('El expediente cambió o ya fue radicado. Actualiza la bandeja antes de continuar.');
      } else setError('No se pudo registrar la preparación. Comprueba tu sesión y reintenta.');
    } catch { setError('Conexión interrumpida. Puedes reintentar sin duplicar la preparación.'); }
    finally { pending.current = false; setBusy(false); }
  }

  if (!preflight) return <section className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4">
    <h4 className="text-sm font-semibold">Control previo de radicación manual</h4>
    <p className="mt-2 text-xs text-white/65">Verificación no disponible. Actualiza la bandeja; el seguimiento manual sigue disponible.</p>
  </section>;

  const checks = [
    { label: 'Identidad KYC verificada', ok: preflight.kycVerified },
    { label: 'Consentimiento de estudio vigente e íntegro', ok: preflight.studyConsentVerified },
    { label: 'Documentos vinculados · ' + preflight.documentCount + ' de 5', ok: preflight.documentCount === 5 },
    { label: 'Objetos privados localizados · ' + preflight.storageObjectCount + ' de 5', ok: preflight.storageObjectCount === 5 },
  ];
  return <section className="mt-4 space-y-3 rounded-xl border border-[#e3b653]/20 bg-black/20 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="flex items-center gap-2 text-sm font-semibold"><FileCheck2 size={18} className="text-[#f0c668]" aria-hidden="true" /> Control previo de radicación manual</h4>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2.5 py-1 text-xs text-white/70"><LockKeyhole size={13} aria-hidden="true" /> Sin envío externo</span>
    </div>
    <p className="text-sm font-semibold text-[#f0c668]">{VANTAGE_PREFLIGHT_LABELS[preflight.state]}</p>
    <ul className="grid gap-2 sm:grid-cols-2">
      {checks.map(check => <li key={check.label} className="flex items-start gap-2 text-xs text-white/75">
        {check.ok ? <CheckCircle2 size={16} className="shrink-0 text-emerald-300" aria-hidden="true" /> : <CircleAlert size={16} className="shrink-0 text-amber-300" aria-hidden="true" />}
        <span>{check.label} · {check.ok ? 'Verificado' : 'Pendiente'}</span>
      </li>)}
    </ul>
    <p className="text-xs text-white/65">Se verifica la integridad del consentimiento y la presencia de metadatos y objetos privados, no la autenticidad documental. El operador debe revisar los documentos y usar únicamente el canal autorizado. No se realiza transferencia automática.</p>
    {preflight.state === 'READY' && <div className="space-y-3 border-t border-white/10 pt-3">
      <label className="flex items-start gap-2 text-sm text-white/80">
        <input className="mt-1 accent-[#e3b653]" type="checkbox" checked={confirmed} disabled={disabled || busy}
          onChange={e => { setConfirmed(e.target.checked); setError(''); }} />
        Confirmo registrar únicamente la huella de preparación local, sin enviar datos a Vantage.
      </label>
      <button type="button" className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-40"
        disabled={!confirmed || disabled || busy} onClick={() => void prepare()}>{busy ? 'Registrando…' : 'Registrar preparación interna'}</button>
    </div>}
    {preflight.state === 'PREPARED' && preflight.preparedAt && <p className="text-xs text-white/65">
      Registrada el {new Date(preflight.preparedAt).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })}. La huella se vincula a la versión {preflight.providerVersion} del historial externo. Completa la revisión de calidad antes de gestionar la radicación manual. Si ya existe una actuación real, registra su constancia sin inventar una revisión previa.
    </p>}
    {preflight.state === 'ALREADY_FILED' && <p className="text-xs text-white/65">Hay una constancia de radicación vigente. No corresponde preparar otro expediente.</p>}
    {preflight.state === 'BLOCKED' && preflight.providerVersion >= 30 && <p className="text-xs text-amber-200">Historial al límite; requiere revisión de soporte.</p>}
    <VantagePilotQuality key={preflight.providerVersion + ':' + preflight.qualityRevision + ':' + preflight.qualityState} preflight={preflight} disabled={disabled} onChanged={onChanged}/>
    {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
  </section>;
}

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, FileText, RefreshCw } from 'lucide-react';
import { VANTAGE_STATUS_LABELS, VANTAGE_STATUS_GUIDANCE, type VantageRequestStatus, isVantageOpen } from '@/lib/credit/vantage-operations';

import {
  VANTAGE_DOCUMENT_KINDS,
  VANTAGE_DOCUMENT_LABELS,
  VANTAGE_MAX_AMOUNT_COP,
  entitiesFor,
  evaluateVantageEligibility,
  formatCop,
  type VantageDocumentKind,
  type VantageProfile,
  VANTAGE_EXCLUSION_NOTICE,
} from '@/lib/credit/vantage-credit';

import { VantageCorrectionRequest } from '@/components/credit/VantageCorrectionRequest';
import type { VantageCorrection } from '@/lib/credit/vantage-corrections';
import { PROVIDER_LABELS, type ProviderSummary } from '@/lib/credit/vantage-provider';

type Req = { id: string; profile_kind: string; entity: string; requested_amount_cop: number; portfolio_purchase_requested: boolean; status: VantageRequestStatus; created_at: string; updated_at: string; decided_at: string | null; provider: ProviderSummary | null };
type State = { enabled: boolean; kycVerified: boolean; requests: Req[]; corrections: VantageCorrection[]; pendingIncidentRequests: string[] | null; pendingDocuments: Array<{ kind: VantageDocumentKind; original_name: string | null }> };
const ERRORS: Record<string, string> = {
  DISABLED: 'La solicitud en línea aún no está activa. Escríbenos por WhatsApp.',
  KYC_REQUIRED: 'Necesitas la identidad verificada para solicitar el estudio.',
  GARNISHMENT_BLOCKED: 'No puedes solicitar el crédito si tienes embargos o un proceso de insolvencia activo.',
  CONTEST_REQUIRED: 'Solo aplica a docentes nombrados por concurso.',
  OPEN_REQUEST: 'Ya tienes una solicitud abierta.',
  CONSENT_CHANGED: 'Los datos cambiaron. Revisa y acepta de nuevo el consentimiento.',
  CONSENT_EXPIRED: 'El consentimiento expiró. Revísalo de nuevo.',
  INVALID_REQUEST: 'Revisa los datos: nombre completo, monto, teléfono de 10 dígitos y entidad.',
  DOCUMENTS_REQUIRED: 'Faltan documentos: cédula por ambos lados y los 3 últimos desprendibles.',
  UNSUPPORTED_TYPE: 'Sube una imagen (JPG, PNG, WebP) o un PDF.',
  TYPE_MISMATCH: 'El archivo no coincide con su tipo. Prueba con otro.',
  TOO_LARGE: 'El archivo supera 8 MB.',
  TOO_LARGE_OR_EMPTY: 'El archivo está vacío o supera 8 MB.',
  RATE_LIMITED: 'Demasiados intentos. Espera unos minutos.',
};
const input = 'mt-1 block min-h-11 w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white';

/** Solicitud persistida de estudio. Hasta que CTG One la encienda, no se muestra y rige el verificador + WhatsApp. */
export function VantageRequestPanel() {
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [uploading, setUploading] = useState<VantageDocumentKind | null>(null);
  const [profile, setProfile] = useState<VantageProfile | ''>('');
  const [entity, setEntity] = useState('');
  const [contest, setContest] = useState<boolean | null>(null);
  const [garnish, setGarnish] = useState<boolean | null>(null);
  const [others, setOthers] = useState<boolean | null>(null);
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState('');
  const [consentText, setConsentText] = useState<string | null>(null);
  const [review, setReview] = useState<{ acceptedAt: string; consentHash: string; idempotencyKey: string } | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/credit/vantage', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      const data: State = await res.json();
      if (typeof data.enabled !== 'boolean' || typeof data.kycVerified !== 'boolean' || !Array.isArray(data.requests) || !Array.isArray(data.pendingDocuments) || !Array.isArray(data.corrections)) throw new Error('incomplete');
      setState(data);
      setFailed(false);
    } catch { setFailed(true); } finally { setRefreshing(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/credit/vantage', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: res.ok, body: await res.json() };
  }

  const amountCop = Number(amount);
  const eligibility = useMemo(() => evaluateVantageEligibility({
    profile: profile || null, entity, appointedByContest: contest, hasGarnishments: garnish, hasOtherCredits: others,
  }), [profile, entity, contest, garnish, others]);
  const uploaded = new Set((state?.pendingDocuments ?? []).map((d) => d.kind));
  const docsComplete = VANTAGE_DOCUMENT_KINDS.every((k) => uploaded.has(k));
  const nameOk = fullName.trim().split(/\s+/).length >= 2 && fullName.trim().length >= 5;
  const valid = docsComplete && nameOk && eligibility.status === 'preliminary_eligible' && Number.isSafeInteger(amountCop) && amountCop >= 1
    && amountCop <= VANTAGE_MAX_AMOUNT_COP && /^[0-9]{10}$/.test(phone);
  const payload = { action: 'request', fullName: fullName.trim(), profile, entity, appointedByContest: contest === true, hasGarnishments: garnish === true, hasOtherCredits: others === true, amountCop, contactPhone: phone };

  async function preview() {
    setBusy(true);
    setMsg(null);
    setConsentText(null);
    setAccepted(false);
    try {
      const { ok, body } = await post(payload);
      if (!ok || !body.consentText || !body.acceptedAt || !body.consentHash) {
        setMsg(ERRORS[body.error] ?? 'No pudimos preparar la solicitud.');
        return;
      }
      setReview({ acceptedAt: body.acceptedAt, consentHash: body.consentHash, idempotencyKey: crypto.randomUUID() });
      setConsentText(body.consentText);
    } catch {
      setMsg('No pudimos preparar la solicitud. Revisa tu conexión y vuelve a intentarlo.');
    } finally { setBusy(false); }
  }

  async function submit() {
    if (busy || uploading || !valid || !review || !accepted || !consentText) return;
    setBusy(true);
    setMsg(null);
    try {
      // Keep the same key across retries, including a lost response after commit.
      const { ok, body } = await post({ ...payload, accept: true, ...review });
      if (!ok || !body.ok) {
        if (body.error === 'CONSENT_EXPIRED' || body.error === 'CONSENT_CHANGED') setConsentText(null);
        setMsg(ERRORS[body.error] ?? 'No pudimos confirmar el envío. Revisa tus solicitudes antes de intentar de nuevo.');
      } else {
        setConsentText(null);
        setAmount('');
        setMsg('Solicitud recibida. Un asesor de CTG One te contactará por WhatsApp.');
      }
      await load();
    } catch {
      setMsg('Se interrumpió la conexión. Consulta el estado de tu solicitud antes de volver a enviarla.');
      await load();
    } finally { setBusy(false); }
  }

  async function upload(kind: VantageDocumentKind, file: File | undefined) {
    if (!file || uploading || busy) return;
    setUploading(kind); setMsg(null); setConsentText(null);
    try {
      const res = await fetch('/api/credit/vantage/documents', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': file.type, 'x-document-kind': kind, 'x-file-name': file.name.replace(/[^\x20-\x7e]/g, '_') }, body: file,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setMsg(ERRORS[body.error] ?? 'No pudimos subir el archivo.');
      await load();
    } catch { setMsg('No pudimos subir el archivo.'); } finally { setUploading(null); }
  }
  async function cancel(id: string) {
    setBusy(true);
    try {
      const r = await post({ action: 'cancel', id });
      setMsg(r.ok ? 'Solicitud cancelada.' : 'No pudimos cancelarla.');
    } catch {
      setMsg('No pudimos confirmar la cancelación. Revisa el estado de tu solicitud.');
    } finally { await load(); setBusy(false); }
  }

  if (failed) return (
    <section className="accountPanel" role="alert">
      <p>No pudimos consultar tus solicitudes de crédito.</p>
      <button type="button" className="mt-3 min-h-11 rounded-xl border border-white/30 px-4" onClick={() => void load()}>Reintentar consulta</button>
    </section>
  );
  if (!state || (!state.enabled && state.requests.length === 0)) return null;
  const hasOpen = state.requests.some((r) => isVantageOpen(r.status));
  const yesNo = (label: string, value: boolean | null, set: (v: boolean) => void) => (
    <fieldset className="text-xs"><legend>{label}</legend>
      <div className="mt-1 flex gap-2">{[true, false].map((v) => (
        <button key={String(v)} type="button" aria-pressed={value === v} onClick={() => { set(v); setConsentText(null); }}
          className={`min-h-11 rounded-lg border px-4 text-sm ${value === v ? 'border-[#e3b653] text-[#e3b653]' : 'border-white/15 text-white/75'}`}>{v ? 'Sí' : 'No'}</button>))}
      </div></fieldset>
  );

  return (
    <section className="accountPanel">
      <div className="accountPanelHeader"><div>
        <p className="accountMicro"><FileText size={12} aria-hidden="true" /> Solicitud de estudio</p>
        <h2>Solicitar mi estudio de crédito</h2>
        <p>Queda registrada en tu cuenta con tu consentimiento. No es una aprobación: depende del estudio y del convenio vigente.</p>
      </div></div>
      <p role="note" className="mb-3 rounded-xl border border-[#e3b653]/30 bg-[#e3b653]/[.06] p-3 text-sm font-semibold text-[#f0c668]">{VANTAGE_EXCLUSION_NOTICE}</p>
      {msg && <p role="status" className="mb-3 text-sm text-[#f0c668]">{msg}</p>}
      {!state.enabled && <p role="status" className="mb-3 rounded-xl border border-white/15 p-3 text-sm text-white/70">La recepción de nuevas solicitudes está pausada. Puedes seguir consultando tus expedientes existentes.</p>}
      {state.enabled && !hasOpen && !state.kycVerified && (
        <div role="status" className="rounded-2xl border border-[#e3b653]/30 bg-[#e3b653]/[.06] p-4 text-sm text-white/85">
          <strong className="block text-[#f0c668]">Primero verifica tu identidad</strong>
          <p className="mt-1">Para solicitar el estudio en línea necesitas la identidad verificada en tu cuenta. Es un solo paso y evita que subas documentos que luego no podamos recibir.</p>
          <a href="/dashboard/kyc" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]">Verificar mi identidad</a>
        </div>
      )}
      {state.enabled && !hasOpen && state.kycVerified && (
        <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <label className="text-xs sm:col-span-2">Nombre completo (como aparece en tu cédula)
            <input className={input} autoComplete="name" value={fullName} onChange={(e) => { setFullName(e.target.value.slice(0, 120)); setConsentText(null); }} /></label>
          <label className="text-xs">Soy
            <select className={input} value={profile} onChange={(e) => { setProfile(e.target.value as VantageProfile | ''); setEntity(''); setContest(null); setConsentText(null); }}>
              <option value="">Elige…</option><option value="pensionado">Pensionado</option><option value="docente">Docente del sector público</option>
            </select></label>
          {profile ? (
            <label className="text-xs">{profile === 'pensionado' ? 'Entidad que paga mi pensión' : 'Secretaría de educación'}
              <select className={input} value={entity} onChange={(e) => { setEntity(e.target.value); setConsentText(null); }}>
                <option value="">Elige…</option>{entitiesFor(profile).map((n) => <option key={n} value={n}>{n}</option>)}
              </select></label>
          ) : null}
          {profile === 'docente' ? yesNo('¿Nombrado por concurso?', contest, setContest) : null}
          {profile ? yesNo('¿Tienes embargos o un proceso de insolvencia activo?', garnish, setGarnish) : null}
          {profile ? yesNo('¿Créditos con otras entidades? (compra de cartera)', others, setOthers) : null}
          <label className="text-xs">Monto a estudiar (COP, hasta {formatCop(VANTAGE_MAX_AMOUNT_COP)})
            <input className={input} inputMode="numeric" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/\D/g, '')); setConsentText(null); }} /></label>
          <label className="text-xs">Celular de contacto (10 dígitos)
            <input className={input} inputMode="numeric" value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '').slice(0, 10)); setConsentText(null); }} /></label>
          <div className="sm:col-span-2">
            <p className="text-sm font-medium text-white/85">Documentos obligatorios · {uploaded.size} de {VANTAGE_DOCUMENT_KINDS.length} cargados</p>
            <p className="mt-1 text-xs text-white/60">Aunque ya verificaste tu identidad, en esta solicitud debes subir de nuevo tu cédula por ambos lados y tus 3 últimos desprendibles de pago. JPG, PNG, WebP o PDF, hasta 8 MB cada uno. Se guardan en un espacio privado, visible solo para ti y CTG One.</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {VANTAGE_DOCUMENT_KINDS.map((kind) => (
                <li key={kind} className="rounded-xl border border-white/10 p-3 text-xs">
                  <span className="block font-medium text-white/85">{VANTAGE_DOCUMENT_LABELS[kind]} {uploaded.has(kind) ? '· ✓ cargado' : '· pendiente'}</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={uploading !== null}
                    aria-label={`Subir: ${VANTAGE_DOCUMENT_LABELS[kind]}`} className="mt-2 block w-full text-xs"
                    onChange={(e) => { void upload(kind, e.target.files?.[0]); e.target.value = ''; }} />
                </li>
              ))}
            </ul>
          </div>
          {eligibility.status === 'not_eligible' ? <p className="text-sm text-amber-300 sm:col-span-2" role="status">{eligibility.reasons.join(' ')}</p> : null}
          <button type="button" disabled={!valid || busy || !!uploading} onClick={() => void preview()} className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50 sm:col-span-2">Revisar consentimiento</button>
        </fieldset>
      )}
      {state.enabled && !hasOpen && state.kycVerified && consentText && (
        <div className="mt-4 rounded-2xl border border-white/10 p-4">
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs leading-5 text-white/80">{consentText}</pre>
          <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} /> Leí y acepto este consentimiento.</label>
          <button type="button" disabled={!accepted || busy || !!uploading} onClick={() => void submit()} className="mt-3 min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50">Enviar solicitud</button>
        </div>
      )}
      {state.requests.length > 0 && (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">Mis solicitudes</h3>
            <button type="button" disabled={busy || refreshing} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/20 px-3 text-xs disabled:opacity-50" onClick={() => void load()}>
              <RefreshCw size={15} aria-hidden="true" /> {refreshing ? 'Actualizando…' : 'Actualizar estado'}
            </button>
          </div>
          {state.requests.map((r) => (
            <article key={r.id} className="rounded-2xl border border-white/10 bg-white/[.025] p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <strong className="block text-[#f0c668]">Solicitud {r.id.slice(0, 8).toUpperCase()}</strong>
                  <p className="mt-1">{formatCop(r.requested_amount_cop)} · {r.entity} · {VANTAGE_STATUS_LABELS[r.status] ?? r.status}{r.portfolio_purchase_requested ? ' · compra de cartera' : ''}</p>
                </div>
                <span className="rounded-full border border-[#e3b653]/25 px-3 py-1 text-xs">{isVantageOpen(r.status) ? 'En trámite' : r.status === 'APPROVED' ? 'Estudio finalizado' : 'Finalizada'}</span>
              </div>
              <ol className="mt-4 grid gap-3 sm:grid-cols-2" aria-label="Seguimiento de solicitud">
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={19} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
                  <div><strong className="block">Solicitud recibida</strong><span className="text-xs text-white/60">{new Date(r.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</span></div>
                </li>
                {r.status !== 'REQUESTED' && <li className="flex items-start gap-2">
                  <Clock3 size={19} className="mt-0.5 shrink-0 text-[#e3b653]" aria-hidden="true" />
                  <div><strong className="block">Última actualización</strong><span className="text-xs text-white/60">{new Date(r.decided_at ?? r.updated_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</span></div>
                </li>}
              </ol>
              <p className="mt-3 text-sm text-white/75">{VANTAGE_STATUS_GUIDANCE[r.status]}</p>
              {r.status === 'APPROVED' && <div className="mt-3 rounded-xl border border-[#e3b653]/25 bg-[#e3b653]/[.05] p-3">
                <p className="text-xs font-semibold text-[#f0c668]">Seguimiento con Vantage</p>
                <strong className="mt-1 block">{r.provider ? PROVIDER_LABELS[r.provider.status] : 'Sin radicación registrada'}</strong>
                {r.provider && <p className="mt-1 text-xs text-white/65">Fecha informada: {r.provider.occurredOn}</p>}
                <p className="mt-2 text-xs text-white/70">Información registrada manualmente por CTG One. Vantage confirma y realiza el desembolso directamente en tu cuenta de pagaduría; no se abona al Saldo CTG.</p>
              </div>}
              {state.pendingIncidentRequests?.includes(r.id)&&<div className="mt-4 rounded-xl border border-amber-300/30 bg-amber-200/5 p-3" role="status">
                <strong className="text-sm text-amber-200">Seguimiento adicional del expediente</strong>
                <p className="mt-1 text-xs text-white/70">Hay una gestión pendiente registrada por CTG One. Un asesor confirmará el siguiente paso por un canal autorizado. No necesitas enviar documentos ni realizar pagos desde este aviso.</p>
              </div>}
              {state.pendingIncidentRequests === null && r.provider && ['FILED','PROVIDER_APPROVED'].includes(r.provider.status) && <p className="mt-2 text-xs text-white/65">No se pudo consultar el seguimiento adicional. Actualiza el estado.</p>}
              <VantageCorrectionRequest rows={state.corrections.filter(c=>c.requestId===r.id)} open={isVantageOpen(r.status)} kycVerified={state.kycVerified} onChanged={load} />
              {isVantageOpen(r.status) && <button type="button" disabled={busy || refreshing} className="mt-3 min-h-11 rounded-lg border border-white/20 px-3 text-xs disabled:opacity-50" onClick={() => void cancel(r.id)}>Cancelar</button>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

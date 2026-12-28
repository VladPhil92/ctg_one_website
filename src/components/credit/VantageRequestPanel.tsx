'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText } from 'lucide-react';

import {
  VANTAGE_DOCUMENT_KINDS,
  VANTAGE_DOCUMENT_LABELS,
  VANTAGE_MAX_AMOUNT_COP,
  entitiesFor,
  evaluateVantageEligibility,
  formatCop,
  type VantageDocumentKind,
  type VantageProfile,
} from '@/lib/credit/vantage-credit';

type Req = { id: string; profile_kind: string; entity: string; requested_amount_cop: number; portfolio_purchase_requested: boolean; status: string; created_at: string };
type State = { enabled: boolean; kycVerified?: boolean; requests: Req[]; pendingDocuments: Array<{ kind: VantageDocumentKind; original_name: string | null }> };
const STATUS: Record<string, string> = { REQUESTED: 'Recibida', IN_STUDY: 'En estudio', APPROVED: 'Aprobada en estudio', REJECTED: 'No aprobada', CANCELLED: 'Cancelada' };
const ERRORS: Record<string, string> = {
  DISABLED: 'La solicitud en línea aún no está activa. Escríbenos por WhatsApp.',
  KYC_REQUIRED: 'Necesitas la identidad verificada para solicitar el estudio.',
  GARNISHMENT_BLOCKED: 'No puedes solicitar el crédito si tienes embargos.',
  CONTEST_REQUIRED: 'Solo aplica a docentes nombrados por concurso.',
  OPEN_REQUEST: 'Ya tienes una solicitud abierta.',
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
  const [acceptedAt, setAcceptedAt] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/credit/vantage', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      setState(await res.json());
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/credit/vantage', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: res.ok, body: await res.json().catch(() => ({})) };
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
    setBusy(true); setMsg(null);
    const r = await post(payload);
    setBusy(false);
    if (r.ok && r.body.consentText) { setConsentText(r.body.consentText); setAcceptedAt(r.body.acceptedAt ?? null); setAccepted(false); } else setMsg(ERRORS[r.body.error] ?? 'No pudimos preparar la solicitud.');
  }
  async function submit() {
    setBusy(true);
    const r = await post({ ...payload, accept: true, acceptedAt, idempotencyKey: crypto.randomUUID() });
    setBusy(false);
    if (r.ok) { setConsentText(null); setAmount(''); setMsg('Solicitud recibida. Un asesor de CTG One te contactará por WhatsApp.'); await load(); } else setMsg(ERRORS[r.body.error] ?? 'No pudimos enviar la solicitud.');
  }
  async function upload(kind: VantageDocumentKind, file: File | undefined) {
    if (!file) return;
    setUploading(kind); setMsg(null); setConsentText(null);
    try {
      const res = await fetch('/api/credit/vantage/documents', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': file.type, 'x-document-kind': kind, 'x-file-name': file.name }, body: file,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setMsg(ERRORS[body.error] ?? 'No pudimos subir el archivo.');
      await load();
    } catch { setMsg('No pudimos subir el archivo.'); } finally { setUploading(null); }
  }
  async function cancel(id: string) {
    const r = await post({ action: 'cancel', id });
    setMsg(r.ok ? 'Solicitud cancelada.' : 'No pudimos cancelarla.');
    await load();
  }

  if (failed || !state || !state.enabled) return null;
  const hasOpen = state.requests.some((r) => r.status === 'REQUESTED' || r.status === 'IN_STUDY');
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
      {msg && <p role="status" className="mb-3 text-sm text-[#f0c668]">{msg}</p>}
      {!hasOpen && state.kycVerified === false && (
        <div role="status" className="rounded-2xl border border-[#e3b653]/30 bg-[#e3b653]/[.06] p-4 text-sm text-white/85">
          <strong className="block text-[#f0c668]">Primero verifica tu identidad</strong>
          <p className="mt-1">Para solicitar el estudio en línea necesitas la identidad verificada en tu cuenta. Es un solo paso y evita que subas documentos que luego no podamos recibir.</p>
          <a href="/dashboard/kyc" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207]">Verificar mi identidad</a>
        </div>
      )}
      {!hasOpen && state.kycVerified !== false && (
        <div className="grid gap-4 sm:grid-cols-2">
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
          {profile ? yesNo('¿Tienes embargos?', garnish, setGarnish) : null}
          {profile ? yesNo('¿Créditos con otras entidades? (compra de cartera)', others, setOthers) : null}
          <label className="text-xs">Monto a estudiar (COP, hasta {formatCop(VANTAGE_MAX_AMOUNT_COP)})
            <input className={input} inputMode="numeric" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/\D/g, '')); setConsentText(null); }} /></label>
          <label className="text-xs">Celular de contacto (10 dígitos)
            <input className={input} inputMode="numeric" value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '').slice(0, 10)); setConsentText(null); }} /></label>
          <div className="sm:col-span-2">
            <p className="text-sm font-medium text-white/85">Documentos obligatorios</p>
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
          <button type="button" disabled={!valid || busy} onClick={() => void preview()} className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50 sm:col-span-2">Revisar consentimiento</button>
        </div>
      )}
      {consentText && (
        <div className="mt-4 rounded-2xl border border-white/10 p-4">
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs leading-5 text-white/80">{consentText}</pre>
          <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} /> Leí y acepto este consentimiento.</label>
          <button type="button" disabled={!accepted || busy} onClick={() => void submit()} className="mt-3 min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50">Enviar solicitud</button>
        </div>
      )}
      {state.requests.length > 0 && (
        <ul className="mt-4 space-y-2 text-sm">
          {state.requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{formatCop(r.requested_amount_cop)} · {r.entity} · {STATUS[r.status] ?? r.status}{r.portfolio_purchase_requested ? ' · compra de cartera' : ''} · {new Date(r.created_at).toLocaleDateString('es-CO')}</span>
              {(r.status === 'REQUESTED' || r.status === 'IN_STUDY') && <button type="button" className="min-h-11 rounded-lg border border-white/20 px-3 text-xs" onClick={() => void cancel(r.id)}>Cancelar</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

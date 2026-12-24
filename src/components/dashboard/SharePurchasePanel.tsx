'use client';

import { useRef, useState } from 'react';
import { CheckCircle2, Clock, Loader2, QrCode, Upload } from 'lucide-react';
import { formatSharePercent } from '@/lib/investment/share-offerings';
import { SHARE_PURCHASE_STATUS_LABEL, SHARE_RISK_TEXT, type SharePurchaseStatus } from '@/lib/investment/share-purchases';

export type ShareInventory = { offeringId: string; maxTenths: number; availableTenths: number; pricePerPercentCop: number; open: boolean };
export type SharePurchaseView = {
  id: string; offering_id: string; tenths: number; amount_cop: number; status: SharePurchaseStatus; payment_reference: string;
  payment_entity: string; expires_at: string; review_note: string | null;
};
export type ShareDestination = { paymentEntity: string; displayName: string; instructions: string | null; usesPisaoQr: boolean };

const cop = (n: number) => `COP ${n.toLocaleString('es-CO')}`;
const ERRORS: Record<string, string> = {
  KYC_REQUIRED: 'Necesitas la identidad verificada para comprar acciones.',
  DISABLED: 'La compra de esta oferta no está habilitada por ahora.',
  OPEN_LIMIT: 'Ya tienes 3 compras abiertas. Termina o espera a que venza alguna.',
  NOT_AVAILABLE: 'Ese porcentaje ya no está disponible. Revisa el disponible e intenta con menos.',
  RATE_LIMITED: 'Demasiados intentos. Intenta de nuevo más tarde.',
  EXPIRED: 'La reserva venció. Haz una nueva.',
  CONTRACT_UNAVAILABLE: 'El contrato de esta oferta aún no está disponible para firmar.',
  PROOF_DUPLICATE: 'Ese comprobante ya fue usado en otra compra.',
  UNSUPPORTED_TYPE: 'Sube una imagen JPG, PNG, WEBP o un PDF.',
  TOO_LARGE: 'El archivo supera 8 MB.', TOO_LARGE_OR_EMPTY: 'El archivo está vacío o supera 8 MB.', TYPE_MISMATCH: 'El archivo no coincide con su formato.',
};
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2)}`);

export function SharePurchasePanel({ offeringId, percentage, tenths, amount, inventory, purchases, destinations, onChanged }: {
  offeringId: string; percentage: string; tenths: number | null; amount: number | null;
  inventory: ShareInventory | undefined; purchases: SharePurchaseView[]; destinations: ShareDestination[]; onChanged: () => void;
}) {
  const [accepted, setAccepted] = useState(false);
  const [contractState, setContractState] = useState<{ text: string; percentage: string } | null>(null);
  const [signed, setSigned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(newKey());
  const fileInput = useRef<HTMLInputElement>(null);
  // Si cambia el porcentaje, el contrato mostrado deja de corresponder y se vuelve a pedir.
  const contract = contractState?.percentage === percentage ? contractState.text : null;
  if (!inventory?.open) return null;

  const mine = purchases.filter(p => p.offering_id === offeringId && (p.status === 'AWAITING_PAYMENT' || p.status === 'PAYMENT_SUBMITTED' || p.status === 'CONFIRMED'));
  const overAvailable = tenths !== null && tenths > inventory.availableTenths;

  // Paso 1: muestra el texto exacto del contrato (no guarda nada). Paso 2: firma y reserva.
  async function submit(sign: boolean) {
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/dashboard/share-purchases', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offeringId, percentage, acceptRisk: accepted, accept: sign, idempotencyKey: key.current }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(ERRORS[data.error] ?? 'No pudimos continuar. Intenta de nuevo.'); return; }
      if (sign) { key.current = newKey(); setAccepted(false); setSigned(false); setContractState(null); onChanged(); }
      else { setContractState(typeof data.contractText === 'string' ? { text: data.contractText, percentage } : null); setSigned(false); }
    } catch { setError('No pudimos continuar. Revisa tu conexión.'); } finally { setBusy(false); }
  }

  async function upload(id: string, file: File | undefined) {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/dashboard/share-purchases/${id}/proof`, { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': file.type, 'X-File-Name': file.name }, body: file });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(ERRORS[data.error] ?? 'No pudimos subir el comprobante.'); return; }
      onChanged();
    } catch { setError('No pudimos subir el comprobante. Revisa tu conexión.'); } finally { setBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  }

  return <div className="mt-5 rounded-xl border border-[#e3b653]/30 bg-[#e3b653]/[.04] p-4">
    <h3 className="font-outfit text-lg font-semibold">Comprar acciones</h3>
    <p className="mt-1 text-sm text-white/70">Disponible hoy: <strong>{formatSharePercent(inventory.availableTenths)} %</strong> de {formatSharePercent(inventory.maxTenths)} %.</p>

    {mine.map(p => {
      const dest = destinations.find(d => d.paymentEntity === p.payment_entity);
      return <div key={p.id} className="mt-4 rounded-lg border border-white/10 p-3 text-sm">
        <p className="flex items-center gap-2 font-semibold">
          {p.status === 'CONFIRMED' ? <CheckCircle2 size={16} className="text-emerald-300" aria-hidden="true" /> : <Clock size={16} className="text-[#e3b653]" aria-hidden="true" />}
          {formatSharePercent(p.tenths)} % · {cop(Number(p.amount_cop))} · {SHARE_PURCHASE_STATUS_LABEL[p.status]}
        </p>
        {p.status === 'AWAITING_PAYMENT' && <div className="mt-3 space-y-3">
          <p>Paga <strong>exactamente {cop(Number(p.amount_cop))}</strong> a <strong>{dest?.displayName ?? 'la sociedad receptora'}</strong> e incluye la referencia <strong>{p.payment_reference}</strong>. Tu reserva vence el {new Date(p.expires_at).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })}.</p>
          {dest?.usesPisaoQr && <div className="flex items-center gap-3"><QrCode size={16} aria-hidden="true" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/api/wallet/payment-qr" alt="QR de pago de Grupo PISÁO" width={160} height={160} className="rounded-xl bg-white p-2" /></div>}
          {dest?.instructions && <p className="whitespace-pre-line rounded-lg bg-black/30 p-3">{dest.instructions}</p>}
          <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-[#e3b653]">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />} Subir comprobante
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} className="sr-only" onChange={e => void upload(p.id, e.target.files?.[0])} />
          </label>
        </div>}
        {p.status === 'PAYMENT_SUBMITTED' && <p className="mt-2 text-white/70">Recibimos tu comprobante. La sociedad confirmará el pago y formalizará tu participación; te avisamos aquí.</p>}
        {p.status === 'CONFIRMED' && <p className="mt-2 text-white/70">Pago confirmado. La formalización de tu participación se hace con la sociedad emisora.</p>}
      </div>;
    })}

    <div className="mt-4">
      <label className="flex items-start gap-2 text-xs leading-5 text-white/75">
        <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} className="mt-1 h-4 w-4" />
        <span>{SHARE_RISK_TEXT}</span>
      </label>
      {overAvailable && <p className="mt-2 text-xs text-amber-200">Solo hay {formatSharePercent(inventory.availableTenths)} % disponible.</p>}
      {!contract && <button type="button" disabled={busy || !accepted || tenths === null || overAvailable || amount === null} onClick={() => void submit(false)}
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#e3b653] px-5 text-sm font-bold text-[#171207] disabled:opacity-50">
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
        {tenths !== null && amount !== null ? `Ver contrato de ${formatSharePercent(tenths)} % por ${cop(amount)}` : 'Elige un porcentaje válido'}
      </button>}
      {contract && <div className="mt-3">
        <pre tabIndex={0} aria-label="Texto completo del contrato" className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-[#080a0c] p-3 text-xs leading-5 text-white/80">{contract}</pre>
        <label className="mt-3 flex items-start gap-2 text-xs leading-5 text-white/75">
          <input type="checkbox" checked={signed} onChange={e => setSigned(e.target.checked)} className="mt-1 h-4 w-4" />
          <span><strong>Acepto y firmo electrónicamente este contrato.</strong> Leí el texto completo. Al firmar se aparta el porcentaje por 48 horas.</span>
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy || !signed} onClick={() => void submit(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#e3b653] px-5 text-sm font-bold text-[#171207] disabled:opacity-50">
            {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Firmar y reservar
          </button>
          <button type="button" disabled={busy} onClick={() => { setContractState(null); setSigned(false); }} className="min-h-11 rounded-xl border border-white/20 px-4 text-sm">Cancelar</button>
        </div>
      </div>}
      <p className="mt-2 text-xs text-white/60">La reserva aparta el porcentaje 48 horas. No se paga dentro de la plataforma: pagas a la sociedad receptora y subes tu comprobante.</p>
      {error && <p role="alert" className="mt-2 text-sm text-amber-200">{error}</p>}
    </div>
  </div>;
}

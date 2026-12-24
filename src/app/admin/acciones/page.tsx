'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageUi';
import { useCallback, useEffect, useState } from 'react';
import { offeringLabel } from '@/lib/transparency/model';
import { formatSharePercent } from '@/lib/investment/share-offerings';
import { ShareProfileEditor } from '@/components/admin/ShareProfileEditor';
import { SHARE_PURCHASE_STATUS_LABEL, type SharePurchaseStatus } from '@/lib/investment/share-purchases';

type Offering = { offering_id: string; max_tenths: number; confirmed_tenths: number; reserved_tenths: number; available_tenths: number; price_per_percent_cop: number; payment_entity: string; enabled: boolean; destination_ready: boolean; contract_pending: string[] };
type RegisterEntry = { id: string; offering_id: string; holder_name: string; entry_type: 'ISSUE' | 'REVERSAL'; tenths: number; created_at: string };
type ContractInfo = { codeVersion: string; approvedVersion: string | null; reason: string | null };
type Destination = { payment_entity: string; display_name: string; instructions: string | null; uses_pisao_qr: boolean; enabled: boolean };
type Purchase = { id: string; buyer: string; offering_id: string; tenths: number; amount_cop: number; status: SharePurchaseStatus; payment_reference: string; payment_entity: string; proof_submitted_at: string | null; review_note: string | null };

const cop = (n: number) => `COP ${Number(n).toLocaleString('es-CO')}`;
const field = 'mt-1 block w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-white';
const btn = 'min-h-11 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white disabled:opacity-50';
const gold = 'min-h-11 rounded-xl bg-[#e3b653] px-4 text-sm font-bold text-[#171207] disabled:opacity-50';
const ERRORS: Record<string, string> = {
  AMOUNT_MISMATCH: 'El monto declarado no coincide con el de la compra.', NOTE_REQUIRED: 'Escribe una nota (mínimo 5 caracteres).',
  REASON_REQUIRED: 'Escribe el motivo (mínimo 10 caracteres).', DESTINATION_REQUIRED: 'Primero configura y habilita el destino de pago de la sociedad.',
  STATE_INVALID: 'La compra cambió de estado. Recarga.', INVALID_REQUEST: 'Revisa los datos (un destino habilitado necesita instrucciones o el QR de PISÁO).',
};

async function act(body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch('/api/admin/share-purchases', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return ERRORS[data.error] ?? 'La acción falló.';
}

export default function AdminSharePurchasesPage() {
  const [data, setData] = useState<{ offerings: Offering[]; destinations: Destination[]; purchases: Purchase[]; contract: ContractInfo; register: RegisterEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/share-purchases', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('read');
      setData(await res.json()); setError(null);
    } catch { setError('No se pudo cargar (solo superadmin).'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (body: Record<string, unknown>) => { setError(await act(body)); await load(); };
  const viewProof = async (id: string) => {
    const res = await fetch(`/api/admin/share-purchases/${id}/proof`, { credentials: 'same-origin' });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.url) window.open(d.url, '_blank', 'noopener,noreferrer'); else setError('No se pudo abrir el comprobante.');
  };

  return (
    <div className="space-y-8 text-white">
      <AdminPageHeader href="/admin/acciones" title="Compra de acciones" description="Todo arranca apagado. Para habilitar una oferta, primero configura y habilita el destino de pago de su sociedad." />
      {error && <p role="alert" className="text-amber-300">{error}</p>}

      <ShareProfileEditor />

      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="font-outfit text-xl font-semibold text-[#e3b653]">Destinos de pago</h2>
        {data?.destinations.map(d => {
          const draft = drafts[d.payment_entity] ?? d.instructions ?? '';
          return <div key={d.payment_entity} className="mt-4 rounded-xl border border-white/10 p-4">
            <p className="font-semibold">{d.display_name} <span className="text-xs text-white/60">· {d.enabled ? 'habilitado' : 'apagado'}</span></p>
            <label className="mt-2 block text-sm">Instrucciones de pago (cuenta o llave Bre-B, titular)
              <textarea className={field} rows={2} value={draft} onChange={e => setDrafts(s => ({ ...s, [d.payment_entity]: e.target.value }))} /></label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={gold} type="button" onClick={() => void run({ action: 'set_destination', paymentEntity: d.payment_entity, instructions: draft, usesPisaoQr: d.uses_pisao_qr, enabled: true })}>Guardar y habilitar</button>
              {d.payment_entity === 'PISAO' && <button className={btn} type="button" onClick={() => void run({ action: 'set_destination', paymentEntity: d.payment_entity, instructions: draft, usesPisaoQr: true, enabled: true })}>Usar el QR de PISÁO y habilitar</button>}
              <button className={btn} type="button" onClick={() => void run({ action: 'set_destination', paymentEntity: d.payment_entity, instructions: draft, usesPisaoQr: d.uses_pisao_qr, enabled: false })}>Apagar</button>
            </div>
          </div>;
        })}
      </section>

      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="font-outfit text-xl font-semibold text-[#e3b653]">Ofertas</h2>
        {data?.offerings.map(o => <div key={o.offering_id} className="mt-4 rounded-xl border border-white/10 p-4 text-sm">
          <p className="font-semibold">{offeringLabel(o.offering_id)} <span className="text-xs text-white/60">· {o.enabled ? 'compra habilitada' : 'apagada'}</span></p>
          {o.contract_pending.length > 0 && <p className="mt-1 text-amber-200">Contrato: faltan datos por definir con el abogado ({o.contract_pending.join(', ')}). La compra no se abre hasta completarlos.</p>}
          <p className="mt-1 text-white/70">Máximo {formatSharePercent(o.max_tenths)} % · vendido {formatSharePercent(o.confirmed_tenths)} % · reservado {formatSharePercent(o.reserved_tenths)} % · disponible {formatSharePercent(o.available_tenths)} % · {cop(o.price_per_percent_cop)} por 1 %</p>
          <label className="mt-2 block">Motivo (mínimo 10 caracteres, queda en auditoría)
            <input className={field} value={notes[`o-${o.offering_id}`] ?? ''} onChange={e => setNotes(s => ({ ...s, [`o-${o.offering_id}`]: e.target.value }))} /></label>
          <div className="mt-3 flex gap-2">
            <button className={gold} type="button" onClick={() => void run({ action: 'set_offering', offeringId: o.offering_id, enabled: true, reason: notes[`o-${o.offering_id}`] ?? '' })}>Habilitar compra</button>
            <button className={btn} type="button" onClick={() => void run({ action: 'set_offering', offeringId: o.offering_id, enabled: false, reason: notes[`o-${o.offering_id}`] ?? '' })}>Apagar</button>
          </div>
        </div>)}
      </section>

      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="font-outfit text-xl font-semibold text-[#e3b653]">Contrato de compraventa</h2>
        {data && <div className="mt-3 text-sm">
          <p className="text-white/70">Versión del texto en el código: <strong>{data.contract.codeVersion}</strong> · versión aprobada: <strong>{data.contract.approvedVersion ?? 'ninguna (compra cerrada)'}</strong></p>
          <p className="mt-1 text-xs text-white/60">Aprueba la versión solo cuando tu abogado haya revisado ese texto y estén completos sus datos de hecho (ver cada oferta).</p>
          <label className="mt-3 block">Motivo (mínimo 10 caracteres, queda en auditoría)
            <input className={field} value={notes['contract'] ?? ''} onChange={e => setNotes(s => ({ ...s, contract: e.target.value }))} /></label>
          <div className="mt-3 flex gap-2">
            <button className={gold} type="button" onClick={() => void run({ action: 'set_contract_version', version: data.contract.codeVersion, reason: notes['contract'] ?? '' })}>Aprobar esta versión</button>
            <button className={btn} type="button" onClick={() => void run({ action: 'set_contract_version', version: '', reason: notes['contract'] ?? '' })}>Retirar aprobación</button>
          </div>
        </div>}
      </section>

      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="font-outfit text-xl font-semibold text-[#e3b653]">Compras</h2>
        {data && !data.purchases.length && <p className="mt-3 text-sm text-white/60">Aún no hay compras.</p>}
        {data?.purchases.map(p => <div key={p.id} className="mt-4 rounded-xl border border-white/10 p-4 text-sm">
          <p className="font-semibold">{p.buyer} · {offeringLabel(p.offering_id)}</p>
          <p className="mt-1 text-white/70">{formatSharePercent(p.tenths)} % · {cop(p.amount_cop)} · {p.payment_reference} · {SHARE_PURCHASE_STATUS_LABEL[p.status]}</p>
          {p.review_note && <p className="mt-1 text-white/60">Nota: {p.review_note}</p>}
          {(p.status === 'PAYMENT_SUBMITTED' || p.status === 'AWAITING_PAYMENT' || p.status === 'CONFIRMED') && <div className="mt-3 space-y-2">
            {p.proof_submitted_at && <button className={btn} type="button" onClick={() => void viewProof(p.id)}>Ver comprobante</button>}
            {p.status === 'PAYMENT_SUBMITTED' && <label className="block">Monto recibido en el banco (COP, entero)
              <input inputMode="numeric" className={field} value={amounts[p.id] ?? ''} onChange={e => setAmounts(s => ({ ...s, [p.id]: e.target.value.replace(/\D/g, '') }))} /></label>}
            <label className="block">Nota (mínimo 5 caracteres)
              <input className={field} value={notes[p.id] ?? ''} onChange={e => setNotes(s => ({ ...s, [p.id]: e.target.value }))} /></label>
            <div className="flex flex-wrap gap-2">
              {p.status === 'PAYMENT_SUBMITTED' && <button className={gold} type="button" disabled={!amounts[p.id]} onClick={() => void run({ action: 'confirm', id: p.id, receivedAmountCop: Number(amounts[p.id]), note: notes[p.id] ?? '' })}>Confirmar pago recibido</button>}
              {p.status !== 'CONFIRMED' && <button className={btn} type="button" onClick={() => void run({ action: 'reject', id: p.id, note: notes[p.id] ?? '' })}>Rechazar</button>}
              {p.status === 'CONFIRMED' && <button className={btn} type="button" onClick={() => void run({ action: 'reverse', id: p.id, note: notes[p.id] ?? '' })}>Revertir (libera el porcentaje)</button>}
            </div>
          </div>}
        </div>)}
      </section>

      <section className="rounded-2xl border border-white/10 p-5">
        <h2 className="font-outfit text-xl font-semibold text-[#e3b653]">Constancia de participación</h2>
        <p className="mt-1 text-xs text-white/60">Registro operativo de pagos confirmados y reversados. No reemplaza el libro de registro de accionistas de la sociedad.</p>
        {data && !data.register.length && <p className="mt-3 text-sm text-white/60">Aún no hay entradas.</p>}
        {data?.register.map(r => <p key={r.id} className="mt-2 text-sm text-white/80">
          {new Date(r.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })} · {r.entry_type === 'ISSUE' ? 'Alta' : 'Reverso'} · {r.holder_name} · {offeringLabel(r.offering_id)} · {formatSharePercent(r.tenths)} %</p>)}
      </section>
    </div>
  );
}

'use client';

import { AdminPageHeader, AdminPanel, DataTable, ErrorNotice, Field, Notice, StatusChip, StatusSteps, btn, type StepState, type Tone } from '@/components/admin/AdminPageUi';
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
const H = '/admin/acciones';
const purchaseTone = (st: SharePurchaseStatus): Tone => (st === 'CONFIRMED' ? 'success' : st === 'PAYMENT_SUBMITTED' ? 'review' : st === 'AWAITING_PAYMENT' ? 'pending' : 'danger');
function purchaseSteps(st: SharePurchaseStatus): Array<{ label: string; state: StepState }> {
  const at: Record<string, number> = { AWAITING_PAYMENT: 1, PAYMENT_SUBMITTED: 2 };
  const cur = st === 'CONFIRMED' ? 3 : (at[st] ?? 1);
  const failed = st !== 'CONFIRMED' && !(st in at);
  return ['Reserva', 'Comprobante', 'Validación'].map((label, i): { label: string; state: StepState } => ({
    label, state: i < cur ? 'done' : i === cur ? (failed ? 'failed' : 'current') : 'todo',
  }));
}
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
    <div className="text-white">
      <AdminPageHeader href={H} title="Compra de acciones" description="Todo arranca apagado. Para habilitar una oferta, primero configura y habilita el destino de pago de su sociedad."
        stats={data ? [
          { label: 'Por validar', value: data.purchases.filter(p => p.status === 'PAYMENT_SUBMITTED').length, tone: data.purchases.some(p => p.status === 'PAYMENT_SUBMITTED') ? 'pending' : 'success' },
          { label: 'Ofertas habilitadas', value: data.offerings.filter(o => o.enabled).length, tone: 'info' },
          { label: data.contract.approvedVersion ? 'Contrato aprobado' : 'Contrato sin aprobar', value: data.contract.approvedVersion ?? 'No', tone: data.contract.approvedVersion ? 'success' : 'neutral' },
        ] : undefined} />
      {error && <div className="mb-4"><ErrorNotice>{error}</ErrorNotice></div>}

      <AdminPanel href={H} title="Compras" hint="Valida el comprobante contra tu banco y confirma con el monto exacto.">
        {data && !data.purchases.length && <p className="text-sm text-text-muted">Aún no hay compras.</p>}
        <ul className="space-y-3">
          {data?.purchases.map(p => <li key={p.id} className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-semibold">{p.buyer} · {offeringLabel(p.offering_id)}</p>
                <p className="mt-1 text-xs text-text-muted"><span className="tabular-nums">{formatSharePercent(p.tenths)} %</span> · <span className="tabular-nums">{cop(p.amount_cop)}</span> · <span className="font-mono">{p.payment_reference}</span></p></div>
              <StatusChip tone={purchaseTone(p.status)}>{SHARE_PURCHASE_STATUS_LABEL[p.status]}</StatusChip>
            </div>
            <div className="mt-3"><StatusSteps href={H} label={`Avance de la compra ${p.payment_reference}`} steps={purchaseSteps(p.status)} /></div>
            {p.review_note && <p className="mt-2 text-xs text-text-muted">Nota: {p.review_note}</p>}
            {(p.status === 'PAYMENT_SUBMITTED' || p.status === 'AWAITING_PAYMENT' || p.status === 'CONFIRMED') && <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
              {p.proof_submitted_at && <button className={btn('neutral')} type="button" onClick={() => void viewProof(p.id)}>Ver comprobante</button>}
              <div className="grid gap-3 sm:grid-cols-2">
                {p.status === 'PAYMENT_SUBMITTED' && <Field id={`amt-${p.id}`} label="Monto recibido en el banco" help="COP, entero.">
                  {f => <input {...f} inputMode="numeric" value={amounts[p.id] ?? ''} onChange={e => setAmounts(s => ({ ...s, [p.id]: e.target.value.replace(/\D/g, '') }))} />}</Field>}
                <Field id={`note-${p.id}`} label="Nota" help="Mínimo 5 caracteres.">
                  {f => <input {...f} value={notes[p.id] ?? ''} onChange={e => setNotes(s => ({ ...s, [p.id]: e.target.value }))} />}</Field>
              </div>
              <div className="flex flex-wrap gap-2">
                {p.status === 'PAYMENT_SUBMITTED' && <button className={btn('primary')} type="button" disabled={!amounts[p.id]} onClick={() => void run({ action: 'confirm', id: p.id, receivedAmountCop: Number(amounts[p.id]), note: notes[p.id] ?? '' })}>Confirmar pago recibido</button>}
                {p.status !== 'CONFIRMED' && <button className={btn('warn')} type="button" onClick={() => void run({ action: 'reject', id: p.id, note: notes[p.id] ?? '' })}>Rechazar</button>}
                {p.status === 'CONFIRMED' && <button className={btn('danger')} type="button" onClick={() => void run({ action: 'reverse', id: p.id, note: notes[p.id] ?? '' })}>Revertir (libera el porcentaje)</button>}
              </div>
            </div>}
          </li>)}
        </ul>
      </AdminPanel>

      <AdminPanel href={H} title="Ofertas" hint="Máximo, vendido, reservado y disponible por sociedad.">
        <div className="space-y-3">
          {data?.offerings.map(o => <div key={o.offering_id} className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{offeringLabel(o.offering_id)}</p>
              <StatusChip tone={o.enabled ? 'success' : 'neutral'}>{o.enabled ? 'Compra habilitada' : 'Apagada'}</StatusChip>
            </div>
            {o.contract_pending.length > 0 && <div className="mt-3"><Notice>Contrato: faltan datos por definir con el abogado ({o.contract_pending.join(', ')}). La compra no se abre hasta completarlos.</Notice></div>}
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
              {([['Máximo', `${formatSharePercent(o.max_tenths)} %`], ['Vendido', `${formatSharePercent(o.confirmed_tenths)} %`], ['Reservado', `${formatSharePercent(o.reserved_tenths)} %`], ['Disponible', `${formatSharePercent(o.available_tenths)} %`], ['Precio por 1 %', cop(o.price_per_percent_cop)]] as const).map(([k, v]) =>
                <div key={k} className="rounded-xl border border-white/10 px-3 py-2"><dt className="text-[10px] uppercase tracking-wider text-text-dim">{k}</dt><dd className="mt-0.5 font-semibold tabular-nums text-white">{v}</dd></div>)}
            </dl>
            <div className="mt-3 max-w-xl"><Field id={`reason-${o.offering_id}`} label="Motivo" help="Mínimo 10 caracteres, queda en auditoría.">
              {f => <input {...f} value={notes[`o-${o.offering_id}`] ?? ''} onChange={e => setNotes(s => ({ ...s, [`o-${o.offering_id}`]: e.target.value }))} />}</Field></div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={btn('primary')} type="button" onClick={() => void run({ action: 'set_offering', offeringId: o.offering_id, enabled: true, reason: notes[`o-${o.offering_id}`] ?? '' })}>Habilitar compra</button>
              <button className={btn('neutral')} type="button" onClick={() => void run({ action: 'set_offering', offeringId: o.offering_id, enabled: false, reason: notes[`o-${o.offering_id}`] ?? '' })}>Apagar</button>
            </div>
          </div>)}
        </div>
      </AdminPanel>

      <AdminPanel href={H} title="Destinos de pago" hint="Cuenta o QR de cada sociedad a la que paga el comprador.">
        <div className="space-y-3">
          {data?.destinations.map(d => {
            const draft = drafts[d.payment_entity] ?? d.instructions ?? '';
            return <div key={d.payment_entity} className="rounded-2xl border border-white/10 bg-black/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{d.display_name}</p><StatusChip tone={d.enabled ? 'success' : 'neutral'}>{d.enabled ? 'Habilitado' : 'Apagado'}</StatusChip></div>
              <div className="mt-3"><Field id={`dest-${d.payment_entity}`} label="Instrucciones de pago" help="Cuenta o llave Bre-B, titular.">
                {f => <textarea {...f} rows={2} value={draft} onChange={e => setDrafts(s => ({ ...s, [d.payment_entity]: e.target.value }))} />}</Field></div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={btn('primary')} type="button" onClick={() => void run({ action: 'set_destination', paymentEntity: d.payment_entity, instructions: draft, usesPisaoQr: d.uses_pisao_qr, enabled: true })}>Guardar y habilitar</button>
                {d.payment_entity === 'PISAO' && <button className={btn('ghost')} type="button" onClick={() => void run({ action: 'set_destination', paymentEntity: d.payment_entity, instructions: draft, usesPisaoQr: true, enabled: true })}>Usar el QR de PISÁO y habilitar</button>}
                <button className={btn('neutral')} type="button" onClick={() => void run({ action: 'set_destination', paymentEntity: d.payment_entity, instructions: draft, usesPisaoQr: d.uses_pisao_qr, enabled: false })}>Apagar</button>
              </div>
            </div>;
          })}
        </div>
      </AdminPanel>

      <AdminPanel href={H} title="Contrato de compraventa" hint="Aprueba la versión solo cuando tu abogado haya revisado ese texto y estén completos sus datos de hecho (ver cada oferta).">
        {data && <div className="text-sm">
          <p className="text-text-muted">Versión del texto en el código: <strong className="text-white">{data.contract.codeVersion}</strong> · versión aprobada: <strong className="text-white">{data.contract.approvedVersion ?? 'ninguna (compra cerrada)'}</strong></p>
          <div className="mt-3 max-w-xl"><Field id="contract-reason" label="Motivo" help="Mínimo 10 caracteres, queda en auditoría.">
            {f => <input {...f} value={notes['contract'] ?? ''} onChange={e => setNotes(s => ({ ...s, contract: e.target.value }))} />}</Field></div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={btn('primary')} type="button" onClick={() => void run({ action: 'set_contract_version', version: data.contract.codeVersion, reason: notes['contract'] ?? '' })}>Aprobar esta versión</button>
            <button className={btn('neutral')} type="button" onClick={() => void run({ action: 'set_contract_version', version: '', reason: notes['contract'] ?? '' })}>Retirar aprobación</button>
          </div>
        </div>}
      </AdminPanel>

      <ShareProfileEditor />

      <AdminPanel href={H} title="Constancia de participación" hint="Registro operativo de pagos confirmados y reversados. No reemplaza el libro de registro de accionistas de la sociedad.">
        {data && !data.register.length ? <p className="text-sm text-text-muted">Aún no hay entradas.</p> : data && <DataTable href={H} caption="Constancia de participación" compact>
          <thead><tr><th scope="col">Fecha</th><th scope="col">Tipo</th><th scope="col">Titular</th><th scope="col">Oferta</th><th scope="col">Porcentaje</th></tr></thead>
          <tbody>{data.register.map(r => <tr key={r.id}>
            <td className="whitespace-nowrap">{new Date(r.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })}</td>
            <td><StatusChip tone={r.entry_type === 'ISSUE' ? 'success' : 'danger'}>{r.entry_type === 'ISSUE' ? 'Alta' : 'Reverso'}</StatusChip></td>
            <td>{r.holder_name}</td><td>{offeringLabel(r.offering_id)}</td><td className="tabular-nums">{formatSharePercent(r.tenths)} %</td></tr>)}</tbody>
        </DataTable>}
      </AdminPanel>
    </div>
  );
}

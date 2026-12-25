'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AdminPanel, EmptyState, ErrorNotice, Field, StatusChip, StatusSteps, btn } from './AdminPageUi';

interface KycDocumentRow {
  id: string;
  document_type: string;
  storage_path: string;
  signedUrl: string | null;
}

interface KycSubmissionRow {
  id: string;
  user_id: string;
  status: string;
  created_at: string;
  profiles: { email: string; full_name: string | null } | null;
  kyc_documents: KycDocumentRow[];
}

export const KycReviewQueue: React.FC<{ submissions: KycSubmissionRow[] }> = ({ submissions }) => {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const approve = async (id: string, data: Record<string, unknown>) => {
    setError(null);
    setPendingId(id);
    try {
      const res = await fetch(`/api/admin/kyc/${id}/approve`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? 'No se pudo aprobar');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo aprobar');
    } finally {
      setPendingId(null);
    }
  };

  const reject = async (id: string) => {
    const reason = window.prompt('Motivo del rechazo (visible para el usuario):');
    if (!reason) return;
    setError(null);
    setPendingId(id);
    try {
      const res = await fetch(`/api/admin/kyc/${id}/reject`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? 'No se pudo rechazar');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo rechazar');
    } finally {
      setPendingId(null);
    }
  };

  if (submissions.length === 0) {
    return <EmptyState href="/admin/kyc" title="No hay verificaciones pendientes" text="Las solicitudes de identidad enviadas por los usuarios aparecerán aquí para su revisión." />;
  }

  return (
    <div className="space-y-4">
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <ul className="space-y-4">
        {submissions.map((s) => (
          <AdminPanel as="li" key={s.id} href="/admin/kyc" title={s.profiles?.full_name ?? '—'}
            hint={<>{s.profiles?.email} · Enviado: {new Date(s.created_at).toLocaleString('es-CO')}</>}
            aside={<StatusChip tone="pending">En revisión</StatusChip>}>
            <StatusSteps href="/admin/kyc" label={`Avance de la verificación de ${s.profiles?.full_name ?? 'usuario'}`}
              steps={[{ label: 'Enviado', state: 'done' }, { label: 'Revisión documental', state: 'current' }, { label: 'Vinculado', state: 'todo' }]} />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-[10px] uppercase tracking-wider text-text-dim">Documentos</span>
              {s.kyc_documents.map((doc) => (
                <a key={doc.id} href={doc.signedUrl ?? '#'} target="_blank" rel="noopener noreferrer" className={btn('neutral')}>
                  Ver {doc.document_type}
                </a>
              ))}
            </div>
            <IdentityApprovalForm
              documents={s.kyc_documents.map(d => d.document_type)}
              disabled={pendingId === s.id}
              onApprove={data => approve(s.id, data)}
              onReject={() => reject(s.id)}
              id={s.id}
            />
          </AdminPanel>
        ))}
      </ul>
    </div>
  );
};

function IdentityApprovalForm({ documents, disabled, onApprove, onReject, id }: {
  id: string;
  onReject: () => void;
  documents: string[];
  disabled: boolean;
  onApprove: (data: Record<string, unknown>) => Promise<void>;
}) {
  const passport = documents.includes('passport_bio');
  const [country, setCountry] = useState(passport ? '' : 'CO');
  const [number, setNumber] = useState('');
  const [legalName, setLegalName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [authenticityMethod, setAuthenticityMethod] = useState('');
  const [holderMethod, setHolderMethod] = useState('');
  const [authentic, setAuthentic] = useState(false);
  const [holder, setHolder] = useState(false);
  const fid = (n: string) => `kyc-${id}-${n}`;
  return (
    <form className="mt-5 border-t border-white/10 pt-4" autoComplete="off" onSubmit={async event => {
      event.preventDefault();
      await onApprove({ kind: passport ? 'PASSPORT' : 'CO_CC', country: country.toUpperCase(),
        documentNumber: number, legalName, birthDate, authenticityMethod, holderMethod, authenticityChecked: authentic, holderChecked: holder });
      setNumber('');
      setLegalName('');
      setBirthDate('');
    }}>
      <h3 className="text-sm font-semibold text-white">Revisión de identidad · {passport ? 'Pasaporte' : 'Cédula colombiana'}</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {passport && <Field id={fid('country')} label="País emisor" help="Código ISO de dos letras.">
          {f => <input {...f} required pattern="[A-Za-z]{2}" maxLength={2} value={country} onChange={e => setCountry(e.target.value.toUpperCase())} />}</Field>}
        <Field id={fid('number')} label="Número del documento verificado">
          {f => <input {...f} required type="password" autoComplete="off" minLength={4} maxLength={32} value={number} onChange={e => setNumber(e.target.value)} />}</Field>
        <Field id={fid('name')} label="Nombre legal completo según el documento">
          {f => <input {...f} required minLength={4} maxLength={200} value={legalName} onChange={e => setLegalName(e.target.value)} />}</Field>
        <Field id={fid('birth')} label="Fecha de nacimiento verificada">
          {f => <input {...f} required type="date" value={birthDate} onChange={e => setBirthDate(e.target.value)} />}</Field>
        <Field id={fid('auth')} label="Método de revisión documental">
          {f => <select {...f} required value={authenticityMethod} onChange={e => setAuthenticityMethod(e.target.value)}>
            <option value="">Seleccione el método</option>
            <option value="issuer_registry">Consulta a fuente emisora autorizada</option>
            <option value="supervised_document_check">Inspección documental supervisada</option>
          </select>}</Field>
        <Field id={fid('holder')} label="Comprobación de titularidad">
          {f => <select {...f} required value={holderMethod} onChange={e => setHolderMethod(e.target.value)}>
            <option value="">Seleccione el método</option>
            <option value="in_person">Presencial</option>
            <option value="supervised_remote">Remota supervisada</option>
          </select>}</Field>
      </div>
      <fieldset className="mt-4 space-y-1">
        <legend className="sr-only">Confirmaciones del revisor</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4" required checked={authentic}
          onChange={e => setAuthentic(e.target.checked)} /> Comprobé autenticidad y vigencia del documento.</label>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4" required checked={holder}
          onChange={e => setHolder(e.target.checked)} /> Comprobé la titularidad y revisé posibles identidades existentes.</label>
      </fieldset>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" className={btn('primary')} disabled={disabled || !authentic || !holder || !authenticityMethod || !holderMethod}>Vincular y aprobar</button>
        <button type="button" className={btn('warn')} disabled={disabled} onClick={onReject}>Rechazar</button>
      </div>
    </form>
  );
}

'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';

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
    return <p style={{ color: 'var(--text-muted)' }}>No hay verificaciones pendientes.</p>;
  }

  return (
    <div className="space-y-4">
      {error && <p className="text-sm" style={{ color: 'var(--error)' }}>{error}</p>}
      {submissions.map((s) => (
        <div key={s.id} className="p-6 rounded-lg border" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)' }}>
          <div className="flex items-start justify-between mb-4">
            <div>
              <p className="text-white font-medium">{s.profiles?.full_name ?? '—'}</p>
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>{s.profiles?.email}</p>
              <p className="text-xs mt-1" style={{ color: 'var(--text-dim)' }}>
                Enviado: {new Date(s.created_at).toLocaleString('es-CO')}
              </p>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => reject(s.id)} disabled={pendingId === s.id} variant="secondary" size="sm">
                Rechazar
              </Button>
            </div>
          </div>
          <div className="flex gap-3 flex-wrap">
            {s.kyc_documents.map((doc) => (
              <a
                key={doc.id}
                href={doc.signedUrl ?? '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-accent hover:underline px-3 py-2 rounded border"
                style={{ borderColor: 'var(--border)' }}
              >
                Ver {doc.document_type}
              </a>
            ))}
          </div>
          <IdentityApprovalForm
            documents={s.kyc_documents.map(d => d.document_type)}
            disabled={pendingId === s.id}
            onApprove={data => approve(s.id, data)}
          />
        </div>
      ))}
    </div>
  );
};

function IdentityApprovalForm({ documents, disabled, onApprove }: {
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
  return (
    <form className="mt-5 space-y-3" autoComplete="off" onSubmit={async event => {
      event.preventDefault();
      await onApprove({ kind: passport ? 'PASSPORT' : 'CO_CC', country: country.toUpperCase(),
        documentNumber: number, legalName, birthDate, authenticityMethod, holderMethod, authenticityChecked: authentic, holderChecked: holder });
      setNumber('');
      setLegalName('');
      setBirthDate('');
    }}>
      <p className="text-sm">Revisión de identidad · {passport ? 'Pasaporte' : 'Cédula colombiana'}</p>
      {passport && <label className="block text-sm">País emisor (código ISO de dos letras)
        <input required pattern="[A-Za-z]{2}" maxLength={2} value={country} onChange={e => setCountry(e.target.value.toUpperCase())}
          className="accountFile" />
      </label>}
      <label className="block text-sm">Número del documento verificado
        <input required type="password" autoComplete="off" minLength={4} maxLength={32} value={number}
          onChange={e => setNumber(e.target.value)} className="accountFile" />
      </label>
      <label className="block text-sm">Nombre legal completo según el documento
        <input required minLength={4} maxLength={200} value={legalName} onChange={e => setLegalName(e.target.value)} className="accountFile" />
      </label>
      <label className="block text-sm">Fecha de nacimiento verificada
        <input required type="date" value={birthDate} onChange={e => setBirthDate(e.target.value)} className="accountFile" />
      </label>
      <label className="block text-sm">Método de revisión documental
        <select required className="accountFile" value={authenticityMethod} onChange={e => setAuthenticityMethod(e.target.value)}>
          <option value="">Seleccione el método</option>
          <option value="issuer_registry">Consulta a fuente emisora autorizada</option>
          <option value="supervised_document_check">Inspección documental supervisada</option>
        </select>
      </label>
      <label className="block text-sm">Comprobación de titularidad
        <select required className="accountFile" value={holderMethod} onChange={e => setHolderMethod(e.target.value)}>
          <option value="">Seleccione el método</option>
          <option value="in_person">Presencial</option>
          <option value="supervised_remote">Remota supervisada</option>
        </select>
      </label>
      <label className="block text-sm"><input type="checkbox" required checked={authentic}
        onChange={e => setAuthentic(e.target.checked)} /> Comprobé autenticidad y vigencia del documento.</label>
      <label className="block text-sm"><input type="checkbox" required checked={holder}
        onChange={e => setHolder(e.target.checked)} /> Comprobé la titularidad y revisé posibles identidades existentes.</label>
      <Button type="submit" disabled={disabled || !authentic || !holder || !authenticityMethod || !holderMethod} variant="primary" size="sm">Vincular y aprobar</Button>
    </form>
  );
}




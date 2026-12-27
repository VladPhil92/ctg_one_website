'use client';

import { asKycUpload } from '@/lib/kyc/upload-file';
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle2,
  FileCheck2,
  Fingerprint,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { AccountSurface } from '@/components/dashboard/AccountSurface';
import { KycUnlockGuide } from '@/components/dashboard/KycUnlockGuide';
import { KycProgress } from '@/components/dashboard/KycProgress';
import styles from '@/components/dashboard/KycVisual.module.css';
import { useAuth } from '@/contexts/AuthContext';
import { useLatestKycSubmission } from '@/hooks/useLatestKycSubmission';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

const MAX_FILE_BYTES = 8 * 1024 * 1024;
type RequiredDocument = 'cedula_front' | 'cedula_back' | 'passport_bio';

function isAlreadyUploadedError(error: { message?: string; statusCode?: string } | null) {
  if (!error) return false;
  return error.statusCode === '409' || /already exists|duplicate/i.test(error.message ?? '');
}

export default function KycUploadPage() {
  const { userId, profile, isAuthenticated, isLoading: isAuthLoading, refreshProfile } = useAuth();
  const { submission, isLoading: isSubmissionLoading, refresh: refreshSubmission } = useLatestKycSubmission();
  const router = useRouter();
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [kind, setKind] = useState<'cedula' | 'passport'>('cedula');
  const [passportFile, setPassportFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [consent, setConsent] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);

  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      router.replace('/iniciar-sesion?next=/dashboard/kyc');
    }
  }, [isAuthenticated, isAuthLoading, router]);

  const handleSubmit = async () => {
    setError(null);

    if (!isSupabaseConfigured || !userId) {
      setError('La verificación de identidad no está disponible todavía.');
      return;
    }
    if ((kind === 'cedula' && (!frontFile || !backFile)) || (kind === 'passport' && !passportFile)) {
      setError('Adjunta los documentos requeridos para continuar.');
      return;
    }
    if ((kind === 'cedula' ? [frontFile, backFile] : [passportFile]).some(file => file && file.size > MAX_FILE_BYTES)) {
      setError('Cada archivo debe pesar menos de 8MB.');
      return;
    }

    if ((kind === 'cedula' ? [frontFile, backFile] : [passportFile]).some(file => file && !asKycUpload(file))) {
      setError('Usa una foto (JPG, PNG, WebP o HEIC) o un PDF.');
      return;
    }

    if (!consent) { setError('Debes autorizar el tratamiento de tus datos para continuar.'); return; }
    setIsSubmitting(true);
    try {
      const supabase = createClient();
      const { error: consentError } = await supabase.rpc('record_identity_consent');
      if (consentError) throw consentError;
      const { data: submissionId, error: beginError } = await supabase.rpc('begin_kyc_submission');
      if (beginError) throw beginError;
      if (typeof submissionId !== 'string' || !submissionId) {
        throw new Error('No se pudo iniciar la presentación KYC.');
      }

      // On a resumed intake, discard only the other document type. Storage
      // deletion is restricted to the owner's still-uploading submission.
      const alternate = kind === 'cedula' ? ['passport_bio'] : ['cedula_front', 'cedula_back'];
      const { error: removeError } = await supabase.storage.from('kyc-documents')
        .remove(alternate.map(type => `${userId}/${submissionId}/${type}`));
      if (removeError) throw removeError;
      const { error: clearError } = await supabase.rpc('clear_kyc_alternate_documents', {
        p_submission_id: submissionId, p_kind: kind === 'cedula' ? 'CO_CC' : 'PASSPORT',
      });
      if (clearError) throw clearError;

      const uploads: Array<{ documentType: RequiredDocument; file: File }> = kind === 'cedula'
        ? [{ documentType: 'cedula_front', file: frontFile! }, { documentType: 'cedula_back', file: backFile! }]
        : [{ documentType: 'passport_bio', file: passportFile! }];

      for (const { documentType, file: selected } of uploads) {
        const file = asKycUpload(selected)!;
        const path = `${userId}/${submissionId}/${documentType}`;
        const { error: uploadError } = await supabase.storage
          .from('kyc-documents')
          .upload(path, file, {
            cacheControl: '3600',
            contentType: file.type,
            upsert: false,
          });

        // A retry after a browser/network interruption may encounter an object
        // that was durably uploaded during the previous attempt. The path is
        // deterministic, so that object is the intended retry target.
        if (uploadError && !isAlreadyUploadedError(uploadError)) throw uploadError;

        const { error: registerError } = await supabase.rpc('register_kyc_document', {
          p_submission_id: submissionId,
          p_document_type: documentType,
          p_storage_path: path,
        });
        if (registerError) throw registerError;
      }

      const { error: finalizeError } = await supabase.rpc('finalize_kyc_submission', {
        p_submission_id: submissionId,
      });
      if (finalizeError) throw finalizeError;

      await Promise.all([refreshProfile(), refreshSubmission()]);
      setJustSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Puedes volver a intentar: la presentación incompleta se reanudará sin duplicarse.`
          : 'No se pudo enviar tu verificación. Puedes volver a intentar sin crear una solicitud duplicada.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isAuthLoading || !isAuthenticated) return null;

  const kycStatus = profile?.kyc_status ?? 'not_submitted';
  const showForm = !justSubmitted && (kycStatus === 'not_submitted' || kycStatus === 'rejected');

  return (
    <AccountSurface
      area="identity"
      code="ID-04"
      eyebrow="Identity Layer"
      title="Verificación de identidad"
      description="Protege las capacidades financieras de tu cuenta mediante una validación documental vinculada a tu identidad CTG One."
      icon={<Fingerprint size={20} />}
    >
      <KycProgress status={kycStatus} justSubmitted={justSubmitted} />

      {kycStatus === 'verified' && (
        <StatusNotice tone="success" icon={<CheckCircle2 size={17} />} title="Identidad verificada">
          Tu Identity Layer está validado. Ya puedes acceder a los flujos que requieren KYC.
        </StatusNotice>
      )}

      {(kycStatus === 'pending' || justSubmitted) && (
        <StatusNotice tone="warning" icon={<ShieldCheck size={17} />} title="Verificación en revisión">
          Recibimos tu documentación. Un administrador debe completar la revisión antes de habilitar las capacidades protegidas.
        </StatusNotice>
      )}

      {!isSubmissionLoading && kycStatus === 'rejected' && submission?.rejection_reason && (
        <StatusNotice tone="error" icon={<ShieldAlert size={17} />} title="Verificación requiere atención">
          {submission.rejection_reason}
        </StatusNotice>
      )}

      {showForm && <KycUnlockGuide />}

      {showForm && (
        <section className="accountPanel">
          <div className="accountPanelHeader">
            <div>
              <p className="accountMicro">Document capture</p>
              <h2>Registrar documento</h2>
              <p>Selecciona tu documento vigente. Adjunta archivos legibles de hasta 8 MB cada uno.</p>
            </div>
            <div className="accountNode"><ScanFace size={17} /></div>
          </div>

          <form onSubmit={(event) => { event.preventDefault(); void handleSubmit(); }}>
            <label className="accountField">
              <span className="accountFieldLabel">Tipo de documento</span>
              <select value={kind} onChange={event => setKind(event.target.value as 'cedula' | 'passport')} className="accountFile">
                <option value="cedula">Cédula de ciudadanía colombiana</option>
                <option value="passport">Pasaporte</option>
              </select>
            </label>
            {kind === 'cedula' ? <>
            <FileField
              label="Cédula — lado frontal"
              hint="Frente del documento, legible y completo"
              onChange={setFrontFile}
            />
            <FileField
              label="Cédula — lado posterior"
              hint="Reverso del documento, legible y completo"
              onChange={setBackFile}
            />
            </> : <FileField label="Pasaporte — página de datos" hint="Incluye la fotografía y la zona de lectura mecánica completas" onChange={setPassportFile} />}
            <p className="accountNotice mb-5">La revisión vinculará tu documento a una sola cuenta. Si ya tienes una cuenta, utiliza la recuperación de acceso.</p>

            <label className="accountField mb-5">
              <span><input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} />{' '}
                Autorizo el tratamiento de mi documento y datos de identidad para verificar mi titularidad y prevenir cuentas duplicadas. La revisión la realiza personal autorizado. Puedo solicitar acceso, corrección o supresión conforme a la política de privacidad de CTG One.
              </span>
            </label>

            {error && <p className="accountError"  role="alert">{error}</p>}

            <div className="accountNotice mb-5">
              <FileCheck2 size={17} />
              <div>
                <strong>Documentos protegidos y reanudables</strong>
                <p>Los archivos usan rutas privadas determinísticas. Si la conexión se interrumpe, el siguiente intento reanuda la misma presentación y no crea duplicados.</p>
              </div>
            </div>

            <Button
              type="submit"
              loading={isSubmitting}
              variant="primary"
              size="md"
              icon={<UploadCloud size={16} />}
              iconPosition="left"
            >
              Enviar para revisión
            </Button>
          </form>
        </section>
      )}
      <p className="mt-5"><Link className="text-accent underline" href="/dashboard/kyc/provider">Verificación asistida de identidad</Link></p>
      <p className="mt-5"><Link className="text-accent underline" href="/dashboard/identity-recovery">Solicitar recuperación de identidad</Link></p>
    </AccountSurface>
  );
}

function StatusNotice({
  title,
  tone,
  icon,
  children,
}: {
  title: string;
  tone: 'success' | 'warning' | 'error';
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={`accountNotice ${tone}`} role="status" aria-live="polite">
      {icon}
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
    </div>
  );
}

function FileField({
  label,
  hint,
  onChange,
}: {
  label: string;
  hint: string;
  onChange: (file: File | null) => void;
}) {
  // Display only: the page still validates size and type before submitting.
  const [picked, setPicked] = useState<File | null>(null);
  return (
    <label className="accountField">
      <span className="accountFieldLabel">{label}</span>
      <input
        type="file"
        accept="image/*,application/pdf"
        onChange={(event) => { const file = event.target.files?.[0] ?? null; setPicked(file); onChange(file); }}
        className="accountFile"
        required
      />
      <span className="block mt-2 text-[10px] text-white/55">{hint}</span>
      {picked && (
        <output className={`${styles.identity} ${styles.file}`} data-large={picked.size > MAX_FILE_BYTES}>
          <CheckCircle2 size={13} aria-hidden="true" />
          <span>{picked.size > MAX_FILE_BYTES ? `${picked.name} supera los 8 MB` : `Archivo listo: ${picked.name}`}</span>
        </output>
      )}
    </label>
  );
}



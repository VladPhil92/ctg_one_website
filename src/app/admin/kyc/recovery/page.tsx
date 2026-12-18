import { KycOperationalReadiness } from '@/components/security/KycOperationalReadiness';
import { IdentityRecoveryQueue } from '@/components/security/IdentityRecoveryQueue';

export default function RecoveryQueuePage() {
  return <main className="space-y-5 p-6">
    <h1 className="text-3xl font-bold">Recuperación y alertas de identidad</h1>
    <p>Acceso restringido a Finanzas, Auditoría y Superadministración con segundo factor.</p>
    <KycOperationalReadiness />
    <IdentityRecoveryQueue />
  </main>;
}

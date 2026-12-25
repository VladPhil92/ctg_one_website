// Presentation-only mapping from the profile's KYC status to the progress shown to the participant.
// Only the exact value 'verified' ever shows the final step as done; anything unknown falls back to
// "not submitted" so the screen never over-states what the server has approved.
import type { KycStatus } from '@/types/domain';

export type KycStepStatus = 'done' | 'current' | 'todo' | 'failed';
export type KycStep = { key: 'document' | 'review' | 'verified'; label: string; status: KycStepStatus };

const LABELS = { document: 'Documento', review: 'Revisión', verified: 'Verificada' } as const;

export function kycProgress(status: KycStatus | string | null | undefined, justSubmitted = false): KycStep[] {
  const effective = justSubmitted ? 'pending' : status;
  const step = (key: KycStep['key'], state: KycStepStatus): KycStep => ({ key, label: LABELS[key], status: state });
  switch (effective) {
    case 'pending': return [step('document', 'done'), step('review', 'current'), step('verified', 'todo')];
    case 'verified': return [step('document', 'done'), step('review', 'done'), step('verified', 'done')];
    case 'rejected': return [step('document', 'done'), step('review', 'failed'), step('verified', 'todo')];
    default: return [step('document', 'current'), step('review', 'todo'), step('verified', 'todo')];
  }
}

/** Accessible, color-independent summary of where the verification is. */
export function kycProgressSummary(status: KycStatus | string | null | undefined, justSubmitted = false): string {
  return kycProgress(status, justSubmitted)
    .map(step => `${step.label}: ${step.status === 'done' ? 'completado' : step.status === 'current' ? 'en curso' : step.status === 'failed' ? 'requiere atención' : 'pendiente'}`)
    .join('. ');
}

// Presentation-only mapping from a top-up claim state to the progress shown to the participant.
// It never decides money: only `reconciled` means Saldo CTG was credited (see topup-claims.ts).
import type { TopupClaimState } from './topup-claims';

export type TopupStepStatus = 'done' | 'current' | 'todo' | 'failed';
export type TopupStep = { key: 'sent' | 'verified' | 'credited' | 'rejected'; label: string; status: TopupStepStatus };

const LABELS = { sent: 'Enviada', verified: 'Verificada', credited: 'Acreditada', rejected: 'Rechazada' } as const;

export function topupProgress(state: TopupClaimState): TopupStep[] {
  switch (state) {
    case 'submitted':
      return [
        { key: 'sent', label: LABELS.sent, status: 'done' },
        { key: 'verified', label: LABELS.verified, status: 'current' },
        { key: 'credited', label: LABELS.credited, status: 'todo' },
      ];
    case 'verified':
      return [
        { key: 'sent', label: LABELS.sent, status: 'done' },
        { key: 'verified', label: LABELS.verified, status: 'done' },
        { key: 'credited', label: LABELS.credited, status: 'current' },
      ];
    case 'reconciled':
      return [
        { key: 'sent', label: LABELS.sent, status: 'done' },
        { key: 'verified', label: LABELS.verified, status: 'done' },
        { key: 'credited', label: LABELS.credited, status: 'done' },
      ];
    case 'rejected':
      return [
        { key: 'sent', label: LABELS.sent, status: 'done' },
        { key: 'rejected', label: LABELS.rejected, status: 'failed' },
      ];
  }
}

/** Accessible, color-independent summary of where the claim is. */
export function topupProgressSummary(state: TopupClaimState): string {
  return topupProgress(state)
    .map(step => `${step.label}: ${step.status === 'done' ? 'completado' : step.status === 'current' ? 'en curso' : step.status === 'failed' ? 'no aprobada' : 'pendiente'}`)
    .join('. ');
}

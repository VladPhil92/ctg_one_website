// Presentation-only: where an identity-recovery request is, for the progress strip. The server owns the status;
// this never decides anything. Only the exact status 'closed' shows the answer step as done, and no timing is promised.
export type RecoveryStepKey = 'request' | 'review' | 'answer';
export type RecoveryStepStatus = 'done' | 'current' | 'todo';
export type RecoveryStep = { key: RecoveryStepKey; label: string; status: RecoveryStepStatus };

const LABELS: Record<RecoveryStepKey, string> = { request: 'Solicitud', review: 'Revisión', answer: 'Respuesta' };

export function recoveryProgress(status: string | null | undefined): RecoveryStep[] {
  const step = (key: RecoveryStepKey, state: RecoveryStepStatus): RecoveryStep => ({ key, label: LABELS[key], status: state });
  if (status === 'closed') return [step('request', 'done'), step('review', 'done'), step('answer', 'done')];
  // 'open', 'in_review' and anything unknown: the request exists and is waiting on a person.
  return [step('request', 'done'), step('review', 'current'), step('answer', 'todo')];
}

export function recoveryProgressSummary(status: string | null | undefined): string {
  return recoveryProgress(status)
    .map(s => `${s.label}: ${s.status === 'done' ? 'completado' : s.status === 'current' ? 'en curso' : 'pendiente'}`)
    .join('. ');
}

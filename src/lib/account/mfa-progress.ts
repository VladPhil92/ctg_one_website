// Presentation-only: which step of the MFA setup the participant is on. It reads state the page already
// has and never decides authorization; the server and Supabase still enforce AAL2 on financial actions.
export type MfaStepKey = 'authenticator' | 'code' | 'session';
export type MfaStepStatus = 'done' | 'current' | 'todo';
export type MfaStep = { key: MfaStepKey; label: string; status: MfaStepStatus };

const LABELS: Record<MfaStepKey, string> = { authenticator: 'Autenticador', code: 'Código', session: 'Sesión protegida' };

export function mfaProgress({ aal2, hasVerifiedFactor, enrolling }: { aal2: boolean; hasVerifiedFactor: boolean; enrolling: boolean }): MfaStep[] {
  const step = (key: MfaStepKey, status: MfaStepStatus): MfaStep => ({ key, label: LABELS[key], status });
  // Only an AAL2 session shows the last step as done; everything else fails closed to "not protected yet".
  if (aal2 === true) return [step('authenticator', 'done'), step('code', 'done'), step('session', 'done')];
  if (hasVerifiedFactor) return [step('authenticator', 'done'), step('code', 'current'), step('session', 'todo')];
  if (enrolling) return [step('authenticator', 'current'), step('code', 'todo'), step('session', 'todo')];
  return [step('authenticator', 'current'), step('code', 'todo'), step('session', 'todo')];
}

export function mfaProgressSummary(input: Parameters<typeof mfaProgress>[0]): string {
  return mfaProgress(input).map(s => `${s.label}: ${s.status === 'done' ? 'completado' : s.status === 'current' ? 'en curso' : 'pendiente'}`).join('. ');
}

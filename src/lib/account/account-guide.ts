import type { KycStatus } from '@/types/domain';
import type { ActivationReadState } from '@/lib/account/activation';

export type AccountGuideStepStatus = 'done' | 'current' | 'upcoming' | 'review' | 'unknown';

export type AccountGuideStep = {
  key: 'profile' | 'identity' | 'wallet' | 'funds' | 'investment';
  area: 'identity' | 'money' | 'invest';
  title: string;
  detail: string;
  href: string;
  cta: string;
  status: AccountGuideStepStatus;
  optional: boolean;
};

export type AccountGuide = {
  steps: AccountGuideStep[];
  requiredDone: number;
  requiredTotal: number;
  progressPercent: number;
  complete: boolean;
  /** True when at least one step could not be confirmed; progress is then a lower bound. */
  partial: boolean;
};

export type AccountGuideInput = {
  hasCompleteProfile: boolean;
  kycStatus: KycStatus;
  walletState: ActivationReadState;
  walletReady: boolean;
  transactionState: ActivationReadState;
  transactionCount: number;
  investmentState: ActivationReadState;
  /** Allocations in lots plus private-financing positions already held. */
  investmentCount: number;
};

/**
 * Derives the account guide from the same real account state used by the
 * next-best-action plan. A failed read is reported as `unknown`; it is never
 * interpreted as "not done" nor as "done" (fail closed). Investing is optional
 * and never part of the progress denominator.
 */
export function buildAccountGuide(input: AccountGuideInput): AccountGuide {
  const verified = input.kycStatus === 'verified';
  const read = (state: ActivationReadState, done: boolean): AccountGuideStepStatus =>
    state === 'ready' ? (done ? 'done' : 'upcoming') : 'unknown';

  const identityStatus: AccountGuideStepStatus =
    verified ? 'done' : input.kycStatus === 'pending' ? 'review' : 'upcoming';
  const identityDetail =
    verified ? 'Tu identidad está verificada.'
    : input.kycStatus === 'pending' ? 'Estamos revisando tus documentos. Te avisaremos cuando termine.'
    : input.kycStatus === 'rejected' ? 'Tu verificación necesita una corrección. Revisa el motivo y vuelve a enviarla.'
    : 'Sube tus documentos para verificar tu identidad.';

  const steps: AccountGuideStep[] = [
    {
      key: 'profile', area: 'identity', title: 'Completa tu perfil', optional: false,
      detail: input.hasCompleteProfile ? 'Tus datos básicos están completos.' : 'Agrega tu nombre y correo para activar tu cuenta.',
      href: '/dashboard/kyc', cta: 'Completar perfil',
      status: input.hasCompleteProfile ? 'done' : 'upcoming',
    },
    {
      key: 'identity', area: 'identity', title: 'Verifica tu identidad', optional: false,
      detail: identityDetail,
      href: '/dashboard/kyc', cta: input.kycStatus === 'rejected' ? 'Corregir verificación' : input.kycStatus === 'pending' ? 'Ver estado' : 'Subir documentos',
      status: identityStatus,
    },
    {
      key: 'wallet', area: 'money', title: 'Abre tu Wallet', optional: false,
      detail: 'Centraliza tu saldo y tu actividad bajo tu identidad verificada.',
      href: '/dashboard/wallet', cta: 'Abrir Wallet',
      status: read(input.walletState, input.walletReady),
    },
    {
      key: 'funds', area: 'money', title: 'Agrega fondos', optional: false,
      detail: 'Haz tu primer depósito cuando quieras empezar a usar tu saldo.',
      href: '/dashboard/depositos', cta: 'Agregar fondos',
      status: read(input.transactionState, input.transactionCount > 0),
    },
    {
      key: 'investment', area: 'invest', title: 'Explora tu primera inversión', optional: true,
      detail: 'Es opcional. Consulta las oportunidades publicadas y sus condiciones antes de decidir.',
      href: '/inversion/app', cta: 'Explorar inversión',
      status: read(input.investmentState, input.investmentCount > 0),
    },
  ];

  // The first required step that is not done (and not merely unconfirmed) is the current one.
  const currentIndex = steps.findIndex(step => !step.optional && (step.status === 'upcoming' || step.status === 'review'));
  if (currentIndex >= 0 && steps[currentIndex].status === 'upcoming') steps[currentIndex].status = 'current';
  // A rejected verification always needs attention, even when an earlier step is pending.
  if (input.kycStatus === 'rejected' && identityStatus === 'upcoming') steps[1].status = 'current';

  const required = steps.filter(step => !step.optional);
  const requiredDone = required.filter(step => step.status === 'done').length;
  return {
    steps,
    requiredDone,
    requiredTotal: required.length,
    progressPercent: Math.round((requiredDone / required.length) * 100),
    complete: requiredDone === required.length,
    partial: steps.some(step => step.status === 'unknown'),
  };
}

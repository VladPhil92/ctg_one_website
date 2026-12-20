import type { KycStatus } from '@/types/domain';
import type { ActivationReadState, EducationActivationSummary } from '@/lib/account/activation';

export type DashboardShortcut = {
  key: 'identity' | 'wallet' | 'investment' | 'education' | 'rewards';
  title: string;
  detail: string;
  href: string;
  action: string;
  priority: number;
};

export function safeLearningPath(path: string | undefined): string {
  return path && /^\/(?:dashboard\/educacion|jpvalderrama\/campus|learn)(?:\/[a-zA-Z0-9_-]+)*$/.test(path)
    ? path : '/dashboard/educacion';
}

export function buildDashboardShortcuts(input: {
  kyc: KycStatus | null;
  walletState: ActivationReadState;
  hasWallet: boolean;
  investmentState: ActivationReadState;
  allocationCount: number;
  education: EducationActivationSummary;
}): DashboardShortcut[] {
  const { kyc, walletState, hasWallet, investmentState, allocationCount, education } = input;
  const identity: DashboardShortcut = {
    key: 'identity', title: 'Identidad', href: '/dashboard/kyc', action: 'Revisar identidad',
    detail: kyc === 'verified' ? 'Identidad verificada'
      : kyc === 'pending' ? 'Verificación en revisión'
      : kyc === 'rejected' ? 'Requiere corrección'
      : kyc === 'not_submitted' ? 'Verificación pendiente' : 'Estado sin confirmar',
    priority: kyc && kyc !== 'verified' ? 0 : kyc === 'verified' ? 7 : 9,
  };
  const wallet: DashboardShortcut = {
    key: 'wallet', title: 'Mi dinero', href: '/dashboard/wallet', action: 'Abrir Wallet',
    detail: walletState !== 'ready' ? 'Estado sin confirmar' : hasWallet ? 'Wallet vinculada' : 'Sin Wallet vinculada',
    priority: walletState !== 'ready' ? 9 : hasWallet ? 4 : 6,
  };
  const investment: DashboardShortcut = {
    key: 'investment', title: 'Mis inversiones', href: '/dashboard/invertir', action: 'Explorar opciones',
    detail: investmentState !== 'ready' ? 'Estado sin confirmar' : allocationCount > 0
      ? `${allocationCount} ${allocationCount === 1 ? 'participación registrada' : 'participaciones registradas'}`
      : 'Sin participaciones registradas',
    priority: investmentState !== 'ready' ? 9 : allocationCount > 0 ? 3 : 8,
  };
  if (investmentState === 'ready' && allocationCount > 0) {
    investment.href = '/inversion/app';
    investment.action = 'Ver portafolio';
  }
  const learning = education.state === 'ready' ? education.topLearning : null;
  const educationCard: DashboardShortcut = {
    key: 'education', title: 'Mi educación', href: '/dashboard/educacion', action: 'Abrir biblioteca',
    detail: education.state !== 'ready' ? 'Estado sin confirmar'
      : learning ? `${learning.title} · ${Math.max(0, Math.min(100, Math.round(learning.progressPercent)))}% de progreso`
      : education.pendingOrders > 0 ? 'Tienes una orden educativa pendiente'
      : education.activeEntitlements > 0 ? 'Tienes accesos educativos disponibles' : 'Explorar tu biblioteca',
    priority: education.state !== 'ready' ? 9 : learning ? 2 : education.pendingOrders > 0 ? 5 : 8,
  };
  if (learning) {
    educationCard.href = safeLearningPath(learning.continuePath);
    educationCard.action = educationCard.href === '/dashboard/educacion' ? 'Abrir biblioteca' : 'Continuar aprendiendo';
  }
  const rewards: DashboardShortcut = {
    key: 'rewards', title: 'CTG Rewards', href: '/dashboard/rewards', action: 'Consultar Rewards',
    detail: 'Historial de puntos no monetarios. Acumulación y canjes aún no activos.',
    priority: 10,
  };
  return [identity, wallet, investment, educationCard, rewards].sort((a, b) => a.priority - b.priority);
}

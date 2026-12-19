import type { KycStatus } from '@/types/domain';
import type { ActivationReadState, EducationActivationSummary } from '@/lib/account/activation';

export type DashboardAttention = {
  key: 'identity' | 'education' | 'sync';
  title: string;
  detail: string;
  href: string;
  priority: 'action' | 'info';
};

export function buildDashboardAttention(input: {
  kyc: KycStatus | null;
  education: EducationActivationSummary;
  financialState: ActivationReadState;
}): DashboardAttention[] {
  const items: DashboardAttention[] = [];
  if (input.kyc === 'rejected' || input.kyc === 'not_submitted') {
    items.push({
      key: 'identity', title: input.kyc === 'rejected' ? 'Revisa tu identidad' : 'Verifica tu identidad',
      detail: input.kyc === 'rejected' ? 'La verificación requiere corrección.' : 'Completa la verificación de tu cuenta.',
      href: '/dashboard/kyc', priority: 'action',
    });
  } else if (input.kyc === 'pending') {
    items.push({ key: 'identity', title: 'Identidad en revisión', detail: 'Tus documentos están en proceso de validación.', href: '/dashboard/kyc', priority: 'info' });
  }
  if (input.education.state === 'ready' && input.education.pendingOrders > 0) {
    const count = input.education.pendingOrders;
    items.push({ key: 'education', title: 'Órdenes educativas pendientes',
      detail: count === 1 ? 'Tienes una orden pendiente.' : `Tienes ${count} órdenes pendientes.`,
      href: '/dashboard/educacion', priority: 'action' });
  }
  if (input.financialState === 'error' || input.education.state === 'error') {
    items.push({ key: 'sync', title: 'Datos sin confirmar',
      detail: 'Actualiza el panel para volver a consultar tus servicios.', href: '/dashboard', priority: 'info' });
  }
  return items;
}

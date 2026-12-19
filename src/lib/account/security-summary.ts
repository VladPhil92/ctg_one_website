import type { KycStatus } from '@/types/domain';

export type SecuritySummary = {
  ownerId: string;
  identity: KycStatus | 'unknown';
  mfa: 'enabled' | 'not_enabled' | 'unknown';
  session: 'aal1' | 'aal2' | 'unknown';
};

export function identitySecurityLabel(status: SecuritySummary['identity']): string {
  switch (status) {
    case 'verified': return 'Identidad verificada';
    case 'pending': return 'Verificación en revisión';
    case 'rejected': return 'Verificación requiere revisión';
    case 'not_submitted': return 'Identidad pendiente';
    default: return 'Estado no disponible';
  }
}

export function isSecuritySummary(value: unknown): value is SecuritySummary {
  if (!value || typeof value !== 'object') return false;
  const s = value as SecuritySummary;
  return typeof s.ownerId === 'string' && !!s.ownerId &&
    ['verified', 'pending', 'rejected', 'not_submitted', 'unknown'].includes(s.identity) &&
    ['enabled', 'not_enabled', 'unknown'].includes(s.mfa) &&
    ['aal1', 'aal2', 'unknown'].includes(s.session);
}

export const PILOT_CHECKS = {
  realPilotEvidence: 'Verifiqué la evidencia real del piloto en el canal autorizado.',
  authorizedChannelAndConsent: 'Confirmé el convenio vigente, el canal autorizado y las autorizaciones de tratamiento de datos.',
  operationalOwnership: 'Hay un responsable de operación y capacidad para atender solicitudes y novedades.',
  contingencyReviewed: 'Revisé el procedimiento de contingencia, seguimiento y pausa de solicitudes.',
} as const;
export type PilotCheck = keyof typeof PILOT_CHECKS;
export type PilotReadiness = {
  criteriaVersion: 1;
  asOf: string;
  fingerprint: string;
  eligible: boolean;
  counts: {
    requests: number; filed: number; unreviewedFilings: number; terminal: number;
    unmatchedTerminal: number; reconciledDisbursements: number;
    openIncidents: number; unresolvedCorrections: number; overdue: number;
  };
  acceptance: { id: string | null; recordedAt: string | null; revision: number; state: 'NONE' | 'CURRENT' | 'STALE' | 'WITHDRAWN' };
};
export function validPilotChecks(action: unknown, checks: unknown): boolean {
  if (!checks || typeof checks !== 'object' || Array.isArray(checks)) return false;
  const values = checks as Record<string, unknown>;
  const keys = Object.keys(values);
  return action === 'WITHDRAW' ? keys.length === 0 : action === 'ACCEPT' &&
    keys.length === Object.keys(PILOT_CHECKS).length && Object.keys(PILOT_CHECKS).every(key => values[key] === true);
}

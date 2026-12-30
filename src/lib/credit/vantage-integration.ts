// Local review contract only. This is not an external Vantage API contract.
export type VantagePreflightState = 'EXPIRED' | 'NOT_APPROVED' | 'ALREADY_FILED' | 'BLOCKED' | 'READY' | 'PREPARED';

export type VantagePreflight = {
  requestId: string;
  state: VantagePreflightState;
  providerVersion: number;
  kycVerified: boolean;
  studyConsentVerified: boolean;
  documentCount: number;
  storageObjectCount: number;
  fingerprint: string | null;
  preparedAt: string | null;
};

export const VANTAGE_PREFLIGHT_LABELS: Record<VantagePreflightState, string> = {
  EXPIRED: 'Retención vencida',
  NOT_APPROVED: 'Estudio no aprobado',
  ALREADY_FILED: 'Radicación ya registrada',
  BLOCKED: 'Revisión requerida',
  READY: 'Disponible para preparación interna',
  PREPARED: 'Preparación interna registrada',
};

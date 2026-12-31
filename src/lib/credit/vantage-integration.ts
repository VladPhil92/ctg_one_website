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
  qualityState: VantageQualityState;
  qualityRevision: number | null;
  qualityReviewedAt: string | null;
};

export const VANTAGE_PREFLIGHT_LABELS: Record<VantagePreflightState, string> = {
  EXPIRED: 'Retención vencida',
  NOT_APPROVED: 'Estudio no aprobado',
  ALREADY_FILED: 'Radicación ya registrada',
  BLOCKED: 'Revisión requerida',
  READY: 'Disponible para preparación interna',
  PREPARED: 'Preparación interna registrada',
};

export const VANTAGE_QUALITY_CHECKS = {
  identityMatch: 'Comparé identidad, datos declarados y ambos lados del documento legible.',
  incomeDocuments: 'Revisé legibilidad, vigencia y correspondencia de los tres desprendibles.',
  requirementsReviewed: 'Comprobé manualmente los requisitos vigentes del convenio y las inconsistencias del expediente.',
  authorizedChannel: 'Verifiqué la autorización aplicable y el canal permitido para la gestión manual; no autoriza el envío automático.',
} as const;
export type VantageQualityCheck = keyof typeof VANTAGE_QUALITY_CHECKS;
export type VantageQualityState = 'UNAVAILABLE' | 'PENDING' | 'REVIEWED' | 'WITHDRAWN' | 'FILED_REVIEWED' | 'FILED_UNREVIEWED';

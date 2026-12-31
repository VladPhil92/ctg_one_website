import type { VantageRequestStatus } from './vantage-operations';

export const VANTAGE_PENDING_STAGES = ['REQUESTED', 'IN_STUDY', 'AWAITING_FILING', 'AWAITING_PROVIDER', 'AWAITING_DISBURSEMENT'] as const;
export type VantagePendingStage = typeof VANTAGE_PENDING_STAGES[number];
export const VANTAGE_PENDING_LABELS: Record<VantagePendingStage, string> = {
  REQUESTED: 'Por iniciar estudio',
  IN_STUDY: 'En estudio interno',
  AWAITING_FILING: 'Por radicar ante Vantage',
  AWAITING_PROVIDER: 'Por confirmar respuesta',
  AWAITING_DISBURSEMENT: 'Por confirmar desembolso',
};

export type VantageOperationsSnapshot = {
  asOf: string;
  total: number;
  studyApproved: number;
  filed: number;
  providerApproved: number;
  providerRejected: number;
  disbursed: number;
  disbursedCop: number;
  pending: number;
  overdue: number;
  averageStudyHours: number | null;
  studySample: number;
  averageProviderDays: number | null;
  providerSample: number;
  stages: Record<VantagePendingStage, number>;
  alerts: { requestId: string; status: VantageRequestStatus; stage: VantagePendingStage; elapsedHours: number; targetHours: number }[];
  quality?: { filedReviewed: number; filedUnreviewed: number };
  notifications: { queued: number; processing: number; accepted: number; failed: number; skipped: number };
};

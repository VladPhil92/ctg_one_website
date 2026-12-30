import type { VantageDocumentKind } from './vantage-credit';

export const VANTAGE_CORRECTION_REASONS = {
  ILLEGIBLE: 'El documento no es legible',
  INCOMPLETE: 'El documento está incompleto',
  OUTDATED: 'El documento requiere una versión actualizada',
  INCORRECT: 'El archivo no corresponde al requisito',
} as const;
export type VantageCorrectionReason = keyof typeof VANTAGE_CORRECTION_REASONS;
export const VANTAGE_CORRECTION_STATUSES = {
  OPEN: 'Pendiente de tu documento',
  SUBMITTED: 'En revisión documental',
  ACCEPTED: 'Corrección aceptada',
  REJECTED: 'Corrección no aceptada',
  WITHDRAWN: 'Requerimiento retirado',
} as const;
export type VantageCorrection = {
  id: string; requestId: string; kind: VantageDocumentKind; revision: number;
  reason: VantageCorrectionReason; status: keyof typeof VANTAGE_CORRECTION_STATUSES;
  requestedAt: string; dueAt: string; submittedAt: string | null; decidedAt: string | null; documentId: string | null;
};
export function latestCorrections(rows: VantageCorrection[]) {
  const latest = new Map<VantageDocumentKind, VantageCorrection>();
  for (const row of rows) if ((latest.get(row.kind)?.revision ?? 0) < row.revision) latest.set(row.kind, row);
  return [...latest.values()];
}
export function hasUnresolvedCorrections(rows: VantageCorrection[]) {
  return latestCorrections(rows).some(r => ['OPEN','SUBMITTED','REJECTED'].includes(r.status));
}

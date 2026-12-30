export const INCIDENT_REASONS = {
  DOCUMENT_OBSERVATION: 'Observación documental',
  DATA_CLARIFICATION: 'Aclaración de información',
  PORTAL_ISSUE: 'Incidencia del portal',
  FOLLOWUP: 'Seguimiento adicional',
} as const;
export type IncidentKind = keyof typeof INCIDENT_REASONS;
export type IncidentStatus = 'OPEN' | 'RESOLVED' | 'WITHDRAWN';
export type VantageIncident = {
  id: string; requestId: string; kind: IncidentKind; status: IncidentStatus;
  filingSequence: number; caseCurrent: boolean; evidence: string; occurredOn: string;
  openedAt: string; dueAt: string; closedEvidence: string | null; closedOn: string | null; closedAt: string | null;
};
export type VantageIncidentSnapshot = {
  incidents: VantageIncident[]; pending: number; overdue: number;
  alerts: { requestId:string; dueAt:string; overdue:boolean; caseCurrent:boolean }[];
};

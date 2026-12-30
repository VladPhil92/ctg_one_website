/** Recorded manual attestations, not a provider integration or payment instruction. */
export const PROVIDER_EVENTS = ['FILED', 'PROVIDER_APPROVED', 'PROVIDER_REJECTED', 'DISBURSED', 'VOID_LAST'] as const;
export type ProviderEventType = typeof PROVIDER_EVENTS[number];
export type ProviderStatus = Exclude<ProviderEventType, 'VOID_LAST'>;
export const PROVIDER_HISTORY_LIMIT = 30;
export const PROVIDER_LABELS: Record<ProviderEventType, string> = {
  FILED: 'Radicación registrada', PROVIDER_APPROVED: 'Aprobación de Vantage informada',
  PROVIDER_REJECTED: 'No aprobación de Vantage informada', DISBURSED: 'Desembolso informado por Vantage',
  VOID_LAST: 'Registro corregido',
};
export type ProviderPublicEvent = {
  sequence: number; event_type: ProviderEventType; occurred_on: string; voids_sequence: number | null;
};
export type ProviderAdminEvent = ProviderPublicEvent & {
  request_id: string; provider_reference: string; evidence_reference: string; disbursed_amount_cop: number | null; recorded_at: string;
};
export type ProviderSummary = { status: ProviderStatus; occurredOn: string };

export function effectiveProviderEvent<T extends ProviderPublicEvent>(history: readonly T[]): T | null {
  const voided = new Set(history.filter(e => e.event_type === 'VOID_LAST').map(e => e.voids_sequence));
  return history.filter(e => e.event_type !== 'VOID_LAST' && !voided.has(e.sequence))
    .sort((a, b) => b.sequence - a.sequence)[0] ?? null;
}

export function providerSummary(history: readonly ProviderPublicEvent[]): ProviderSummary | null {
  const current = effectiveProviderEvent(history);
  if (!current || current.event_type === 'VOID_LAST') return null;
  return { status: current.event_type, occurredOn: current.occurred_on };
}

export function allowedProviderEvents(current: ProviderPublicEvent | null): ProviderEventType[] {
  if (!current) return ['FILED'];
  if (current.event_type === 'FILED') return ['PROVIDER_APPROVED', 'PROVIDER_REJECTED', 'VOID_LAST'];
  if (current.event_type === 'PROVIDER_APPROVED') return ['DISBURSED', 'VOID_LAST'];
  return ['VOID_LAST'];
}

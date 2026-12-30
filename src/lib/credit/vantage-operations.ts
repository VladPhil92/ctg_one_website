/** Shared, bounded filters and display vocabulary for the Vantage operations queue. */
export const VANTAGE_REQUEST_STATUSES = ['REQUESTED', 'IN_STUDY', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type VantageRequestStatus = typeof VANTAGE_REQUEST_STATUSES[number];
export const VANTAGE_STATUS_LABELS: Record<VantageRequestStatus, string> = {
  REQUESTED: 'Recibida', IN_STUDY: 'En estudio', APPROVED: 'Aprobada en estudio',
  REJECTED: 'No aprobada', CANCELLED: 'Cancelada',
};
export const VANTAGE_QUEUE_STATES = ['OPEN', 'CLOSED', ...VANTAGE_REQUEST_STATUSES] as const;
export type VantageQueueState = typeof VANTAGE_QUEUE_STATES[number];
export const VANTAGE_QUEUE_PROFILES = ['ALL', 'PENSIONADO', 'DOCENTE'] as const;
export type VantageQueueProfile = typeof VANTAGE_QUEUE_PROFILES[number];
export const VANTAGE_QUEUE_PAGE_SIZE = 20;

export function parseVantageQueue(params: URLSearchParams) {
  const state = params.get('state') ?? 'OPEN';
  const profile = params.get('profile') ?? 'ALL';
  const rawPage = params.get('page') ?? '1';
  if (!(VANTAGE_QUEUE_STATES as readonly string[]).includes(state)
      || !(VANTAGE_QUEUE_PROFILES as readonly string[]).includes(profile)
      || !/^[1-9]\d{0,4}$/.test(rawPage)) return null;
  const page = Number(rawPage);
  const statuses: readonly VantageRequestStatus[] = state === 'OPEN' ? ['REQUESTED', 'IN_STUDY']
    : state === 'CLOSED' ? ['APPROVED', 'REJECTED', 'CANCELLED'] : [state as VantageRequestStatus];
  const oldestFirst = state === 'OPEN' || state === 'REQUESTED' || state === 'IN_STUDY';
  const from = (page - 1) * VANTAGE_QUEUE_PAGE_SIZE;
  return { state: state as VantageQueueState, profile: profile as VantageQueueProfile, page, statuses, oldestFirst, from, to: from + VANTAGE_QUEUE_PAGE_SIZE - 1 };
}

export const VANTAGE_STATUS_GUIDANCE: Record<VantageRequestStatus, string> = {
  REQUESTED: 'Recibimos tu solicitud y los documentos obligatorios. El equipo de CTG One revisará el expediente.',
  IN_STUDY: 'El equipo está gestionando el estudio de crédito. Si necesita información adicional te contactará.',
  APPROVED: 'La aprobación del estudio no confirma el desembolso. Vantage te indicará los siguientes pasos.',
  REJECTED: 'El estudio finalizó sin aprobación. Puedes contactar a CTG One si necesitas orientación.',
  CANCELLED: 'Esta solicitud está cancelada. No continúa en estudio.',
};

export function isVantageOpen(status: string) {
  return status === 'REQUESTED' || status === 'IN_STUDY';
}

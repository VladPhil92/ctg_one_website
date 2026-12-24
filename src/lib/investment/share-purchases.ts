import { randomBytes } from 'node:crypto';

/** Versión del texto de riesgos que el comprador reconoce al reservar. Cambiar el texto exige cambiar la versión. */
export const SHARE_RISK_ACK_VERSION = 'acciones-riesgo-v1';

export const SHARE_RISK_TEXT =
  'Entiendo que adquirir acciones implica riesgo de pérdida total o parcial del capital, liquidez limitada y restricciones de transferencia; ' +
  'que la información publicada es de referencia y no es una promesa de rentabilidad; y que la compra solo se perfecciona cuando la sociedad ' +
  'confirma que recibió el pago y formaliza mi participación.';

export const SHARE_PAYMENT_ENTITIES = ['PISAO', 'CTG_SUITES', 'CTG_ONE_TECH'] as const;
export type SharePaymentEntity = typeof SHARE_PAYMENT_ENTITIES[number];

export const SHARE_PURCHASE_STATUSES = ['AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'REVERSED'] as const;
export type SharePurchaseStatus = typeof SHARE_PURCHASE_STATUSES[number];

export const SHARE_PURCHASE_STATUS_LABEL: Record<SharePurchaseStatus, string> = {
  AWAITING_PAYMENT: 'Esperando tu pago',
  PAYMENT_SUBMITTED: 'Comprobante en revisión',
  CONFIRMED: 'Pago confirmado',
  REJECTED: 'Rechazada',
  EXPIRED: 'Vencida',
  REVERSED: 'Revertida',
};

/** Estados que mantienen el porcentaje apartado (reserva o venta). */
export const SHARE_HOLDING_STATUSES: readonly SharePurchaseStatus[] = ['AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'CONFIRMED'];

export function newShareReference(): string {
  return `ACC-${randomBytes(4).toString('hex').toUpperCase()}`;
}

/** Códigos de error de la base de datos → clave pública y estado HTTP. */
export const SHARE_ERRORS: readonly (readonly [string, number, string])[] = [
  ['SHARE_KYC_REQUIRED', 403, 'KYC_REQUIRED'],
  ['SHARE_DISABLED', 409, 'DISABLED'],
  ['SHARE_OPEN_LIMIT', 409, 'OPEN_LIMIT'],
  ['SHARE_NOT_AVAILABLE', 409, 'NOT_AVAILABLE'],
  ['SHARE_OFFERING_NOT_FOUND', 404, 'NOT_FOUND'],
  ['SHARE_NOT_FOUND', 404, 'NOT_FOUND'],
  ['SHARE_STATE_INVALID', 409, 'STATE_INVALID'],
  ['SHARE_PROOF_DUPLICATE', 409, 'PROOF_DUPLICATE'],
  ['SHARE_AMOUNT_MISMATCH', 409, 'AMOUNT_MISMATCH'],
  ['SHARE_NOTE_REQUIRED', 400, 'NOTE_REQUIRED'],
  ['SHARE_REASON_REQUIRED', 400, 'REASON_REQUIRED'],
  ['SHARE_DESTINATION_REQUIRED', 409, 'DESTINATION_REQUIRED'],
  ['SHARE_DESTINATION_NOT_FOUND', 404, 'NOT_FOUND'],
  ['SHARE_CONTRACT_NOT_APPROVED', 409, 'CONTRACT_UNAVAILABLE'],
  ['SHARE_CONTRACT_REQUIRED', 409, 'CONTRACT_REQUIRED'],
  ['SHARE_ACCEPTANCE_INVALID', 400, 'INVALID_REQUEST'],
  ['SHARE_REQUEST_INVALID', 400, 'INVALID_REQUEST'],
  ['SHARE_IDEMPOTENCY_REQUIRED', 400, 'INVALID_REQUEST'],
  ['ADMIN_ACTOR_FORBIDDEN', 403, 'FORBIDDEN'],
];

export function mapShareError(message: string | undefined): { key: string; status: number } | null {
  for (const [code, status, key] of SHARE_ERRORS) if (message?.includes(code)) return { key, status };
  return null;
}

import { randomBytes } from 'node:crypto';

/** Versión del texto de riesgos que el participante reconoce al reservar. Cambiar el texto exige cambiar la versión. */
export const SHARE_RISK_ACK_VERSION = 'participacion-riesgo-v1';

export const SHARE_RISK_TEXT =
  'Entiendo que la participación en utilidades me da derecho a un porcentaje de las utilidades de la unidad de negocio, no me hace socio ni accionista y no me da derechos políticos; ' +
  'que puedo no recibir utilidades y perder total o parcialmente mi aporte; que tiene liquidez limitada y restricciones de cesión, sin mercado secundario organizado; ' +
  'que no cuenta con garantía del Estado ni de FOGAFÍN; que CTG One Technology S.A.S., que opera la plataforma, pertenece al mismo grupo empresarial que las sociedades ofrecidas; ' +
  'que la información publicada es de referencia y no es una promesa de rentabilidad; y que mi participación solo se perfecciona cuando la sociedad ' +
  'confirma que recibió el pago.';

/** Concepto jurídico del 25-dic-2026: colocación privada con menos de 100 destinatarios por sociedad. La base de datos aplica el mismo tope. */
export const SHARE_RECIPIENT_LIMIT = 99;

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
  ['SHARE_PROFILE_INVALID', 400, 'PROFILE_INVALID'],
  ['SHARE_PROFILE_UNCHANGED', 409, 'PROFILE_UNCHANGED'],
  ['SHARE_PROFILE_NOT_PUBLISHED', 409, 'PROFILE_NOT_PUBLISHED'],
  ['SHARE_IDEMPOTENCY_REQUIRED', 400, 'INVALID_REQUEST'],
  ['SHARE_NOT_INVITED', 403, 'NOT_INVITED'],
  ['SHARE_INVITE_LIMIT', 409, 'INVITE_LIMIT'],
  ['SHARE_USER_NOT_FOUND', 404, 'USER_NOT_FOUND'],
  ['SHARE_INVITATION_NOT_FOUND', 404, 'NOT_FOUND'],
  ['SHARE_SECOND_APPROVER_REQUIRED', 409, 'SECOND_APPROVER_REQUIRED'],
  ['SHARE_REFUND_PROOF_REQUIRED', 400, 'REFUND_PROOF_REQUIRED'],
  ['SHARE_REFUND_AMOUNT_MISMATCH', 409, 'REFUND_AMOUNT_MISMATCH'],
  ['ADMIN_ACTOR_FORBIDDEN', 403, 'FORBIDDEN'],
];

export function mapShareError(message: string | undefined): { key: string; status: number } | null {
  for (const [code, status, key] of SHARE_ERRORS) if (message?.includes(code)) return { key, status };
  return null;
}

export type SharePortfolioPurchase = {
  id: string; offeringId: string; tenths: number; amountCop: number; status: string;
  reference: string; expiresAt: string | null; confirmedAt: string | null;
};
export type SharePortfolio = {
  holdings: { offeringId: string; tenths: number; amountCop: number }[];
  pending: SharePortfolioPurchase[];
  totalTenths: number; totalCop: number;
};

const OPEN_STATUSES = ['AWAITING_PAYMENT', 'PAYMENT_SUBMITTED'];

/**
 * Valida la respuesta de /api/dashboard/share-purchases y la reduce a "Mis participaciones".
 * Solo las participaciones CONFIRMADAS cuentan como participación; las reservas abiertas se muestran aparte
 * y nunca se suman. Pesos y décimas de porcentaje son enteros (sin punto flotante).
 */
export function parseSharePortfolio(value: unknown, ownerId: string): SharePortfolio | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as { ownerId?: unknown; purchases?: unknown };
  if (v.ownerId !== ownerId || !Array.isArray(v.purchases) || v.purchases.length > 500) return null;
  const holdings = new Map<string, { offeringId: string; tenths: number; amountCop: number }>();
  const pending: SharePortfolioPurchase[] = [];
  const ids = new Set<string>();
  for (const raw of v.purchases) {
    const p = raw as Record<string, unknown>;
    if (!p || typeof p.id !== 'string' || ids.has(p.id) || typeof p.offering_id !== 'string' || typeof p.status !== 'string' ||
        !Number.isSafeInteger(p.tenths) || (p.tenths as number) <= 0 || !Number.isSafeInteger(p.amount_cop) || (p.amount_cop as number) <= 0 ||
        typeof p.payment_reference !== 'string') return null;
    ids.add(p.id);
    const tenths = p.tenths as number; const amountCop = p.amount_cop as number;
    if (p.status === 'CONFIRMED') {
      const h = holdings.get(p.offering_id) ?? { offeringId: p.offering_id, tenths: 0, amountCop: 0 };
      h.tenths += tenths; h.amountCop += amountCop;
      if (!Number.isSafeInteger(h.tenths) || !Number.isSafeInteger(h.amountCop)) return null;
      holdings.set(p.offering_id, h);
    } else if (OPEN_STATUSES.includes(p.status)) {
      pending.push({ id: p.id, offeringId: p.offering_id, tenths, amountCop, status: p.status, reference: p.payment_reference,
        expiresAt: typeof p.expires_at === 'string' ? p.expires_at : null, confirmedAt: null });
    }
  }
  const list = [...holdings.values()];
  return { holdings: list, pending, totalTenths: list.reduce((a, h) => a + h.tenths, 0), totalCop: list.reduce((a, h) => a + h.amountCop, 0) };
}

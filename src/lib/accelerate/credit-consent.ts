import { createHash } from 'node:crypto';

/** Must match ctg_accelerate_application_settings.consent_version; the database refuses a mismatch. */
export const ACCELERATE_CONSENT_VERSION = 'ACCEL-CONSENT-v1' as const;

const pesos = new Intl.NumberFormat('es-CO');

/**
 * Exact text the user accepts when asking to apply referral acceleration credit to one open mutuo.
 * The server builds it, hashes it and stores the snapshot; the browser never supplies the text.
 */
export function buildAccelerationConsent(input: { paymentReference: string; amountCop: number; acceptedAt: Date }) {
  if (!Number.isSafeInteger(input.amountCop) || input.amountCop < 1) throw new RangeError('Invalid amount');
  const text = [
    'CONSENTIMIENTO DE APLICACIÓN DE CRÉDITO DE ACELERACIÓN (CTG Accelerate)',
    `Versión: ${ACCELERATE_CONSENT_VERSION}`,
    `Fecha y hora de aceptación (UTC): ${input.acceptedAt.toISOString()}`,
    `Mutuo: ${input.paymentReference}`,
    `Crédito de aceleración a aplicar: COP ${pesos.format(input.amountCop)}`,
    '1. Autorizo expresamente que este crédito de aceleración, ganado por referidos verificados, se solicite como reducción del capital pendiente del mutuo indicado.',
    '2. La solicitud solo se aplica si CTG One la aprueba, si el mutuo permite el prepago por acuerdo escrito y si hay presupuesto disponible. Aprobar es una decisión de CTG One y no está garantizada.',
    '3. Aplicar el crédito reduce el capital pendiente y recalcula los intereses de las cuotas pendientes con la misma fórmula del contrato. No cambia el número de cuotas ni sus fechas de vencimiento.',
    '4. El crédito no es dinero, no se paga en efectivo, no es CTGO y no se transfiere a Saldo CTG.',
    '5. Una vez aplicado, el crédito puede revertirse si el referido que lo originó deja de cumplir las condiciones, siempre que ninguna cuota afectada se haya pagado.',
    '6. Puedo cancelar la solicitud mientras no haya sido aprobada.',
  ].join('\n');
  return { version: ACCELERATE_CONSENT_VERSION, text, sha256: createHash('sha256').update(text).digest('hex') };
}

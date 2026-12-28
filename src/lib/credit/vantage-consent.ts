import { createHash } from 'node:crypto';

import { VANTAGE_PARTNER_NAME, formatCop } from './vantage-credit';

/** Must match vantage_credit_settings.consent_version; the database refuses a mismatch. */
export const VANTAGE_CONSENT_VERSION = 'VANTAGE-CONSENT-v1' as const;

export type VantageConsentInput = {
  fullName: string;
  profileLabel: string;
  entity: string;
  amountCop: number;
  hasOtherCredits: boolean;
  acceptedAt: Date;
};

/**
 * Borrador de consentimiento (pendiente de revisión del abogado: habeas data, consulta a centrales de riesgo y
 * autorización de descuento por libranza). Lo construye el servidor, lo hashea y guarda el texto exacto; el
 * navegador nunca envía el texto.
 */
export function buildVantageConsent(input: VantageConsentInput) {
  if (!Number.isSafeInteger(input.amountCop) || input.amountCop < 1) throw new RangeError('Invalid amount');
  const text = [
    'SOLICITUD DE ESTUDIO DE CRÉDITO VANTAGE (libranza)',
    `Versión: ${VANTAGE_CONSENT_VERSION}`,
    `Fecha y hora de aceptación (UTC): ${input.acceptedAt.toISOString()}`,
    `Solicitante: ${input.fullName}`,
    `Perfil: ${input.profileLabel} · ${input.entity}`,
    `Monto que solicito estudiar: ${formatCop(input.amountCop)} (el monto final depende del estudio de crédito)`,
    `Declaro créditos con otras entidades: ${input.hasOtherCredits ? 'sí, y solicito consultar la compra de cartera' : 'no'}`,
    `1. Solicito a CTG One Technology que procese el estudio de mi crédito en convenio con ${VANTAGE_PARTNER_NAME}, que es quien aporta el capital y cobra por libranza.`,
    '2. Declaro que no tengo embargos y que la información entregada es veraz. CTG One puede rechazar la solicitud si no es verificable.',
    '3. Esta solicitud no es una aprobación ni una oferta de crédito: queda sujeta al estudio de crédito y al convenio vigente.',
    '4. Autorizo el tratamiento de los datos de esta solicitud, incluidas las imágenes de mi cédula por ambos lados y mis tres últimos desprendibles de pago, únicamente para el estudio y el contacto por el teléfono indicado.',
    '5. Entiendo que el desembolso y el cobro los realiza Vantage Libranza Plus y que no se acreditan en mi Wallet ni en Saldo CTG.',
    '6. Puedo cancelar la solicitud mientras no tenga decisión.',
  ].join('\n');
  return { version: VANTAGE_CONSENT_VERSION, text, sha256: createHash('sha256').update(text).digest('hex') };
}

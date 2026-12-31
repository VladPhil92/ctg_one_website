import { createHash } from 'node:crypto';

import { VANTAGE_PARTNER_NAME, formatCop } from './vantage-credit';

/** Must match vantage_credit_settings.consent_version; the database refuses a mismatch. */
export const VANTAGE_CONSENT_VERSION = 'VANTAGE-CONSENT-v3' as const;

export type VantageConsentInput = {
  fullName: string;
  profileLabel: string;
  entity: string;
  amountCop: number;
  hasOtherCredits: boolean;
  acceptedAt: Date;
};

/**
 * Consentimiento de la solicitud de estudio. Lo construye el servidor, lo hashea y guarda el texto exacto; el
 * navegador nunca envía el texto. v2: desembolso en la cuenta de pagaduría y conservación de datos por 1 año.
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
    '2. Declaro que no tengo embargos ni procesos activos de insolvencia y que la información entregada es veraz. CTG One puede rechazar la solicitud si no es verificable.',
    '3. Esta solicitud no es una aprobación ni una oferta de crédito: queda sujeta al estudio de crédito y al convenio vigente.',
    '4. Autorizo el tratamiento de los datos de esta solicitud, incluidas las imágenes de mi cédula por ambos lados y mis tres últimos desprendibles de pago, únicamente para el estudio y el contacto por el teléfono indicado.',
    '5. Si el crédito es aprobado, Vantage Libranza Plus lo desembolsa directamente en mi cuenta de pagaduría (pensión o mesada) y cobra las cuotas por libranza. Nada se acredita en mi Wallet ni en Saldo CTG.',
    '6. CTG One conserva los datos y documentos de esta solicitud por 1 año desde que la envío y después los elimina automáticamente. Los documentos que suba y no envíe en una solicitud se eliminan a los 30 días.',
    '7. Puedo cancelar la solicitud mientras no tenga decisión.',
  ].join('\n');
  return { version: VANTAGE_CONSENT_VERSION, text, sha256: createHash('sha256').update(text).digest('hex') };
}

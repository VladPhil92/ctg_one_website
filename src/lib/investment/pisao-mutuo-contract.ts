import { createHash } from 'node:crypto';
import { formatCOP } from './interest-format';

// Contract text for the PISÁO mutuo con interés. Legal terms are NOT invented here: every field the
// owner/lawyer must supply is null until provided. While any placeholder remains the contract cannot be
// rendered for acceptance, so payment collection stays impossible (fail closed).
export const PISAO_MUTUO_CONTRACT_VERSION = 'v0.3-borrador';

export const PISAO_MUTUO_TERMS = {
  lenderEntity: 'GRUPO PISÁO FOOD & DRINKS S.A.S., NIT 902.061.027',
  representative: null as string | null,
  platformOperator: null as string | null,
  useOfFunds: null as string | null,
  usuryCategoryCitation: null as string | null,
  prepayment: null as string | null,
  collateral: null as string | null,
  defaultCureDays: null as number | null,
  objectionDays: null as number | null,
  governingDisputes: null as string | null,
} as const;

export type MutuoContractInput = {
  fullName: string;
  email: string;
  amountCop: number;
  termMonths: 12 | 24 | 36;
  acceptedAtIso: string;
  reference: string;
};

export function pendingContractFields(): string[] {
  return Object.entries(PISAO_MUTUO_TERMS).filter(([, v]) => v === null).map(([k]) => k);
}

export function renderPisaoMutuoContract(input: MutuoContractInput): string | null {
  if (pendingContractFields().length > 0) return null;
  const t = PISAO_MUTUO_TERMS;
  const last3 = input.termMonths - 2;
  return [
    `CONTRATO DE MUTUO CON INTERÉS · ${input.reference} · ${PISAO_MUTUO_CONTRACT_VERSION}`,
    `Aceptación electrónica (hora de Colombia, registrada por el servidor): ${input.acceptedAtIso}`,
    `1. PARTES. Mutuario: ${t.lenderEntity}, representada por ${t.representative}. Mutuante: ${input.fullName} (${input.email}). La plataforma ctgone.com, operada por ${t.platformOperator}, es solo un medio tecnológico: no es parte del mutuo, no garantiza el pago y no capta recursos.`,
    `2. OBJETO Y DESTINO. El Mutuante entrega a título de mutuo comercial con interés ${formatCOP(input.amountCop)} COP. Destino: desarrollo económico y expansión comercial del Mutuario (${t.useOfFunds}). No es un crédito de consumo.`,
    `3. PLAZO. ${input.termMonths} meses desde la Fecha de Desembolso, que es la fecha en que el Mutuario confirma el recibo efectivo del pago en su cuenta.`,
    `4. DESEMBOLSO. El pago se hace al QR de PISÁO con la referencia ${input.reference}. El comprobante es evidencia del Mutuante, no prueba de recibo. El contrato solo produce desembolso cuando el Mutuario verifica en su banco que recibió exactamente ${formatCOP(input.amountCop)} COP. Si el comprobante no se carga dentro de 48 horas desde la aceptación, la solicitud vence sin efecto ni costo.`,
    `5. INTERESES. 3 % mensual (42,58 % efectivo anual) sobre el saldo de capital pendiente al inicio de cada mes, pactado como mutuo mercantil con destino de desarrollo económico y expansión comercial (${t.usuryCategoryCitation}). Se pagan mes vencido, dentro de los 5 días calendario siguientes al cierre de cada periodo mensual contado desde la Fecha de Desembolso.`,
    `6. CAPITAL. Meses 1 a ${last3 - 1}: solo intereses. Últimos tres meses (${last3} a ${input.termMonths}): capital en tres cuotas iguales mensuales, con ajuste del residuo en la última, más intereses sobre el saldo. Cálculos en pesos enteros. El calendario exacto (Anexo 1) se genera al desembolso. Prepago: ${t.prepayment}.`,
    `7. PAGOS Y CONSTANCIA. El Mutuario paga a la cuenta que el Mutuante registre y registra cada pago en la plataforma, que lo muestra al Mutuante. El Mutuante puede objetar un registro dentro de ${t.objectionDays} días. Imputación: mora, intereses, capital.`,
    `8. INCUMPLIMIENTO. Mora de ${t.defaultCureDays} días o insolvencia permiten declarar vencido el plazo, previo aviso escrito. Interés de mora: tasa máxima legal sin exceder la usura. Garantías: ${t.collateral}.`,
    `9. RIESGOS DECLARADOS. Riesgo de incumplimiento del Mutuario; capital comprometido y no líquido durante el plazo; no es depósito ni está garantizado por el Estado, FOGAFÍN ni CTG One; la plataforma no garantiza rentabilidad ni devolución; no es un valor ni da participación en la sociedad.`,
    `10. DECLARACIONES. El Mutuante es mayor de edad y capaz, sus recursos son de origen lícito, actúa por cuenta propia, autoriza verificaciones SARLAFT y conoce el destino del mutuo.`,
    `11. DATOS Y PRUEBA. Ley 1581 de 2012. Aceptación bajo Ley 527 de 1999: se conservan fecha y hora del servidor, versión, hash SHA-256 de este texto, monto, plazo, usuario e IP.`,
    `12. LEY Y CONTROVERSIAS. Ley colombiana. ${t.governingDisputes}.`,
  ].join('\n\n');
}

export function contractSha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

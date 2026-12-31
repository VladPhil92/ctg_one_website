// Controles de cumplimiento del mutuo PISÁO derivados del concepto jurídico de la Fase 03 (22-dic-2026).
// Solo texto y funciones puras: ninguna decisión de dinero vive aquí. Textos aprobados por el abogado de Pablo
// (docs/compliance/PISAO_FASE03_CONCEPTO_JURIDICO.md).

// Tarifa de retención en la fuente sobre los intereses del mutuo, fijada por Pablo el 29-dic-2026. Es informativa:
// el contrato dice «la que corresponda según la ley tributaria» y PISÁO practica la retención al pagar.
export const PISAO_WITHHOLDING_RATE_PCT = 4;

export const PISAO_AFFILIATION_DISCLOSURE =
  'Aviso de vinculación: Grupo PISÁO Food & Drinks S.A.S. (quien recibe tu dinero) y CTG One Technology S.A.S. ' +
  '(quien opera esta plataforma) pertenecen al mismo grupo empresarial y comparten fundador, accionista mayoritario y representante legal. ' +
  'Esto es un conflicto de interés: la plataforma no es independiente de quien te pide el préstamo.';

export const PISAO_RISK_WARNINGS_ES = [
  'Tu dinero no queda en un depósito: no cuenta con seguro de depósitos ni con garantía del Estado ni de FOGAFÍN.',
  'PISÁO puede no pagar intereses ni capital. Si eso pasa, solo tendrías un derecho de crédito sin garantía real ni personal, sujeto a las reglas de insolvencia.',
  'Tu capital queda comprometido durante todo el plazo y no es líquido.',
  'CTG One no garantiza rentabilidad ni la devolución del capital, y el mutuo no es un valor ni te hace socio de PISÁO.',
  'Puedes presentar peticiones, quejas y reclamos en el canal PQR de la plataforma.',
] as const;

export type ProductiveBand = 'POPULAR_UP_TO_6' | 'URBAN_UP_TO_25' | 'LARGER_UP_TO_120';

export const PRODUCTIVE_BAND_LABEL: Record<ProductiveBand, string> = {
  POPULAR_UP_TO_6: 'crédito productivo popular urbano (hasta 6 SMMLV)',
  URBAN_UP_TO_25: 'crédito productivo urbano (más de 6 y hasta 25 SMMLV)',
  LARGER_UP_TO_120: 'crédito productivo de mayor monto (más de 25 y hasta 120 SMMLV)',
};

// Rango del monto en salarios mínimos. Enteros: se compara contra múltiplos del SMMLV, sin decimales.
export function productiveBand(amountCop: number, smmlvCop: number): ProductiveBand | null {
  if (!Number.isSafeInteger(amountCop) || !Number.isSafeInteger(smmlvCop) || amountCop <= 0 || smmlvCop <= 0) return null;
  if (amountCop <= 6 * smmlvCop) return 'POPULAR_UP_TO_6';
  if (amountCop <= 25 * smmlvCop) return 'URBAN_UP_TO_25';
  if (amountCop <= 120 * smmlvCop) return 'LARGER_UP_TO_120';
  return null;
}

export type RateCertification = {
  valid_from: string; valid_to: string; resolution: string; smmlv_cop: number | string;
  ceiling_up_to_6_bp: number; ceiling_up_to_25_bp: number; ceiling_up_to_120_bp: number;
};

// Tasa efectiva anual pactada por plazo, redondeada hacia arriba a punto básico (igual que la base de datos, 0219):
// 12 meses 3 % mensual = 42,576 % E.A. → 4258; 24 meses 2,6 % = 36,072 % → 3608; 36 meses 2,3 % = 31,373 % → 3138.
export const PISAO_AGREED_RATE_BP_BY_TERM = { 12: 4258, 24: 3608, 36: 3138 } as const;
// Tasa mensual vencida pactada por plazo, en puntos básicos (3 %, 2,6 %, 2,3 %); igual a private-financing.ts.
export const PISAO_MONTHLY_RATE_BP_BY_TERM = { 12: 300, 24: 260, 36: 230 } as const;
// La mayor de las tres (12 meses): la usa el panel para el estado general de la certificación.
export const PISAO_AGREED_RATE_BP = 4258;

export function ceilingBpForBand(cert: RateCertification, band: ProductiveBand): number {
  return band === 'POPULAR_UP_TO_6' ? cert.ceiling_up_to_6_bp : band === 'URBAN_UP_TO_25' ? cert.ceiling_up_to_25_bp : cert.ceiling_up_to_120_bp;
}

export const formatBp = (bp: number) => `${Math.trunc(bp / 100)},${String(bp % 100).padStart(2, '0')} %`;

export type ProductiveClassification = {
  band: ProductiveBand; bandLabel: string; smmlvCop: number; ceilingBp: number; resolution: string; validTo: string;
};

// Clasificación que se escribe en el contrato firmado y queda sellada con su hash.
// Devuelve null (el contrato no se genera) si falta certificación o el tope no cubre la tasa pactada.
export function classifyProductiveLoan(amountCop: number, cert: RateCertification | null, termMonths: 12 | 24 | 36 = 12): ProductiveClassification | null {
  if (!cert) return null;
  const smmlvCop = Number(cert.smmlv_cop);
  const band = productiveBand(amountCop, smmlvCop);
  if (!band) return null;
  const ceilingBp = ceilingBpForBand(cert, band);
  if (!Number.isSafeInteger(ceilingBp) || ceilingBp < PISAO_AGREED_RATE_BP_BY_TERM[termMonths]) return null;
  return { band, bandLabel: PRODUCTIVE_BAND_LABEL[band], smmlvCop, ceilingBp, resolution: cert.resolution, validTo: cert.valid_to };
}

export type CertificationHealth = 'MISSING' | 'EXPIRED' | 'EXPIRING_SOON' | 'OK' | 'BELOW_AGREED_RATE';

// Estado para el panel del superadmin. `today` es AAAA-MM-DD en hora de Colombia.
export function certificationHealth(cert: RateCertification | null, today: string): { health: CertificationHealth; daysLeft: number | null } {
  if (!cert) return { health: 'MISSING', daysLeft: null };
  const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const daysLeft = Math.round((ms(cert.valid_to) - ms(today)) / 86_400_000);
  if (today < cert.valid_from || today > cert.valid_to) return { health: 'EXPIRED', daysLeft };
  const lowest = Math.min(cert.ceiling_up_to_6_bp, cert.ceiling_up_to_25_bp, cert.ceiling_up_to_120_bp);
  if (lowest < PISAO_AGREED_RATE_BP) return { health: 'BELOW_AGREED_RATE', daysLeft };
  return { health: daysLeft <= 5 ? 'EXPIRING_SOON' : 'OK', daysLeft };
}

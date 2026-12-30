/**
 * Crédito Vantage — datos de dominio y elegibilidad preliminar.
 *
 * CTG One Technology actúa como marca promotora en convenio con Vantage Libranza
 * Plus: Vantage aporta el capital y realiza el cobro por libranza. Aquí NO se
 * inventan tasas, plazos ni montos: solo el tope informado («hasta», según
 * estudio de crédito) y las listas de convenios entregadas por la administración.
 *
 * La elegibilidad de este módulo es PRELIMINAR y declarativa. La decisión final
 * es del estudio de crédito y del convenio vigente; nunca se presenta como
 * aprobación.
 */

export const VANTAGE_MAX_AMOUNT_COP = 150_000_000 as const;
export const VANTAGE_WHATSAPP_E164 = '573186428218' as const;
export const VANTAGE_WHATSAPP_DISPLAY = '+57 318 642 8218' as const;
export const VANTAGE_PARTNER_NAME = 'Vantage Libranza Plus' as const;
export const VANTAGE_LEGAL_NOTICE =
  'Sujeto a estudio de crédito y convenio vigente. Crédito otorgado y cobrado por libranza por Vantage Libranza Plus; CTG One Technology actúa como marca promotora y realiza el estudio con el código autorizado por Vantage.' as const;

export const VANTAGE_PENSION_PAYERS = [
  'Andina Seguros',
  'Asulado',
  'Colfondos',
  'Colpensiones',
  'Fiduprevisora',
  'FOPEP',
  'Mapfre',
  'Positiva Compañía de Seguros',
  'Protección',
  'Seguros Bolívar S. A.',
  'Seguros de Vida Alfa',
] as const;

export const VANTAGE_EDUCATION_SECRETARIATS = [
  'Antioquia',
  'Bolívar',
  'Cali',
  'Casanare',
  'Cundinamarca',
  'Envigado',
  'Magdalena',
  'Montería',
  'Norte de Santander',
  'Riohacha',
  'Santander',
  'Sincelejo',
  'Sucre',
  'Uribia',
  'Valledupar',
  'Yopal',
] as const;

/** Documentos obligatorios de cada solicitud, aunque el usuario ya haya pasado KYC. */
export const VANTAGE_DOCUMENT_KINDS = ['CEDULA_FRENTE', 'CEDULA_REVERSO', 'DESPRENDIBLE_1', 'DESPRENDIBLE_2', 'DESPRENDIBLE_3'] as const;
export type VantageDocumentKind = (typeof VANTAGE_DOCUMENT_KINDS)[number];
export const VANTAGE_DOCUMENT_LABELS: Readonly<Record<VantageDocumentKind, string>> = {
  CEDULA_FRENTE: 'Cédula, lado frontal',
  CEDULA_REVERSO: 'Cédula, lado posterior',
  DESPRENDIBLE_1: 'Desprendible de pago más reciente',
  DESPRENDIBLE_2: 'Desprendible de pago anterior',
  DESPRENDIBLE_3: 'Desprendible de pago de hace 3 meses',
};

/** Aviso visible de exclusión; se muestra en todas las secciones de crédito. */
export const VANTAGE_EXCLUSION_NOTICE = 'Importante: para solicitar el crédito no debes tener embargos ni procesos activos de insolvencia.';

export type VantageProfile = 'pensionado' | 'docente';

export const VANTAGE_REQUIREMENTS: Readonly<Record<VantageProfile, readonly string[]>> = {
  pensionado: [
    'Ser pensionado de una de las pagadurías con convenio vigente.',
    'No tener embargos ni procesos activos de insolvencia.',
    'Aprobar el estudio de crédito según tu capacidad de pago.',
  ],
  docente: [
    'Ser docente del sector público, nombrado por concurso, vinculado a una de las secretarías de educación con convenio vigente.',
    'No tener embargos ni procesos activos de insolvencia.',
    'Aprobar el estudio de crédito según tu capacidad de pago.',
  ],
};

export type VantageEligibilityInput = {
  profile: VantageProfile | null;
  /** Pagaduría o secretaría elegida de las listas de convenio. */
  entity: string;
  /** Docente: nombrado por concurso (carrera docente). */
  appointedByContest: boolean | null;
  hasGarnishments: boolean | null;
  hasOtherCredits: boolean | null;
};

export type VantageEligibility =
  | { status: 'incomplete'; reasons: readonly string[] }
  | { status: 'not_eligible'; reasons: readonly string[] }
  | { status: 'preliminary_eligible'; reasons: readonly string[]; portfolioPurchase: boolean };

export function entitiesFor(profile: VantageProfile): readonly string[] {
  return profile === 'pensionado' ? VANTAGE_PENSION_PAYERS : VANTAGE_EDUCATION_SECRETARIATS;
}

export function evaluateVantageEligibility(input: VantageEligibilityInput): VantageEligibility {
  if (!input.profile) return { status: 'incomplete', reasons: ['Elige si eres pensionado o docente.'] };

  const list = entitiesFor(input.profile);
  if (!input.entity) {
    return {
      status: 'incomplete',
      reasons: [input.profile === 'pensionado' ? 'Elige la entidad que paga tu pensión.' : 'Elige tu secretaría de educación.'],
    };
  }
  if (!list.includes(input.entity)) {
    return { status: 'not_eligible', reasons: ['Esa entidad no está en la lista de convenios activos.'] };
  }
  if (input.profile === 'docente' && input.appointedByContest === null) {
    return { status: 'incomplete', reasons: ['Indica si fuiste nombrado por concurso.'] };
  }
  if (input.hasGarnishments === null) return { status: 'incomplete', reasons: ['Indica si tienes embargos o un proceso de insolvencia activo.'] };
  if (input.hasOtherCredits === null) return { status: 'incomplete', reasons: ['Indica si tienes créditos con otras entidades.'] };

  const blockers: string[] = [];
  if (input.profile === 'docente' && input.appointedByContest === false) {
    blockers.push('El crédito para docentes aplica solo a docentes del sector público nombrados por concurso.');
  }
  if (input.hasGarnishments) blockers.push('No puedes tener embargos ni procesos activos de insolvencia para solicitar el crédito.');
  if (blockers.length > 0) return { status: 'not_eligible', reasons: blockers };

  return {
    status: 'preliminary_eligible',
    reasons: ['Cumples los requisitos declarados. La aprobación depende del estudio de crédito y del convenio vigente.'],
    portfolioPurchase: input.hasOtherCredits === true,
  };
}

export function formatCop(amount: number): string {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(amount);
}

/** Mensaje prellenado para WhatsApp; no contiene documentos ni datos sensibles. */
export function buildVantageWhatsappUrl(input: VantageEligibilityInput): string {
  const lines = ['Hola, quiero solicitar el Crédito Vantage (estudio de crédito).'];
  if (input.profile) {
    lines.push(input.profile === 'pensionado' ? `Soy pensionado. Pagaduría: ${input.entity || 'por confirmar'}.` : `Soy docente. Secretaría: ${input.entity || 'por confirmar'}.`);
  }
  if (input.hasOtherCredits) lines.push('Tengo créditos con otras entidades y quiero consultar compra de cartera.');
  return `https://wa.me/${VANTAGE_WHATSAPP_E164}?text=${encodeURIComponent(lines.join(' '))}`;
}

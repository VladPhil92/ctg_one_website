import { createHash } from 'node:crypto';
import { shareOfferings, formatSharePercent } from './share-offerings';
import { formatCOP } from './interest-format';

// Contrato de participación en utilidades, versión v1.0. Ninguna unidad de
// negocio vende acciones; el participante adquiere el derecho económico a un porcentaje de las utilidades de la unidad
// (sin calidad de socio ni derechos políticos). Los datos de hecho que solo la administración conoce (razón social, NIT, base de
// cálculo del porcentaje, periodicidad de pago y plazo) siguen en null hasta que se carguen: no se inventan. Mientras alguno
// siga en null el contrato no se genera y la oferta no puede habilitarse. Precio, porcentaje, referencia y hora los fija el
// servidor, nunca el navegador. Cambiar el texto exige cambiar la versión; la versión aprobada la fija un SUPER_ADMIN en la base.
export const SHARE_CONTRACT_VERSION = 'participacion-v1.0';

type Fact = string | null;

export const SHARE_CONTRACT_COMMON_TERMS: Record<'platformOperator' | 'platformCompensation' | 'informationRights' | 'transferRestrictions' | 'governingForum', Fact> = {
  platformOperator: 'CTG One Technology S.A.S.',
  // La define la administración. Si no hay comisión, debe decirlo expresamente (no dejarlo vacío).
  platformCompensation: null,
  informationRights:
    'con cada pago de utilidades la Sociedad entregará al Participante un informe que muestre las utilidades del período, la base de cálculo aplicada y su porcentaje, soportado en sus estados financieros, y le dará acceso a esos soportes cuando los solicite por escrito',
  transferRestrictions:
    'El derecho no es negociable ni transferible por el Participante sin autorización previa y escrita de la Sociedad, y no puede ofrecerse al público en general.',
  governingForum:
    'las partes buscarán un arreglo directo durante quince (15) días calendario; si no lo logran, acudirán a conciliación extrajudicial en derecho (Ley 2220 de 2022) y, en su defecto, a la jurisdicción ordinaria, ante los jueces civiles del domicilio principal de la Sociedad',
};

export type OfferingContractTerms = { companyName: Fact; companyNit: Fact; profitBase: Fact; paymentPeriodicity: Fact; term: Fact };
// Datos por unidad de negocio. Pablo los carga aquí cuando entregue razones sociales y condiciones de cada unidad.
const terms = (companyName: Fact = null, companyNit: Fact = null): OfferingContractTerms => ({ companyName, companyNit, profitBase: null, paymentPeriodicity: null, term: null });
export const SHARE_CONTRACT_OFFERING_TERMS: Record<string, OfferingContractTerms> = {
  'pisao-mall-plaza': terms('GRUPO PISÁO FOOD & DRINKS S.A.S.', '902.061.027'),
  'pisao-bocagrande': terms('GRUPO PISÁO FOOD & DRINKS S.A.S.', '902.061.027'),
  // Sociedad por definir; el pago va a la cuenta de la sociedad que contrata.
  'ctg-pub-sincelejo': terms(),
  'ctg-suites-floridablanca': terms('CTG SUITES S.A.S.'),
  'big-day-tota': terms('CTG SUITES S.A.S.'),
  worldmakers: terms('CTG ONE TECHNOLOGY S.A.S.'),
};

export function pendingShareContractFields(offeringId: string): string[] {
  const offering = SHARE_CONTRACT_OFFERING_TERMS[offeringId];
  if (!offering) return ['offering'];
  const blank = (v: Fact) => v === null || v.trim() === '';
  return [
    ...Object.entries(SHARE_CONTRACT_COMMON_TERMS).filter(([, v]) => blank(v)).map(([k]) => k),
    ...Object.entries(offering).filter(([, v]) => blank(v)).map(([k]) => `${k}`),
  ];
}

// Revelación de vinculación societaria (cláusula 13). La administración confirma que describe bien a todas las sociedades.
export const SHARE_AFFILIATION_DISCLOSURE =
  'Aviso de vinculación: CTG One Technology S.A.S. (quien opera esta plataforma) y las sociedades con las que se celebran estos contratos pertenecen al mismo grupo empresarial y comparten fundador, accionista mayoritario y representante legal. ' +
  'Esto es un conflicto de interés: la plataforma no es independiente de la Sociedad.';

export type ShareContractInput = {
  offeringId: string; fullName: string; email: string; tenths: number; pricePerPercentCop: number; amountCop: number;
  reference: string; acceptedAtIso: string; paymentEntityName: string;
};

export function renderShareContract(input: ShareContractInput): string | null {
  const offer = shareOfferings.find(o => o.id === input.offeringId);
  if (!offer || pendingShareContractFields(input.offeringId).length > 0) return null;
  const o = SHARE_CONTRACT_OFFERING_TERMS[input.offeringId];
  const c = SHARE_CONTRACT_COMMON_TERMS;
  const percent = `${formatSharePercent(input.tenths)} %`;
  const amount = formatCOP(input.amountCop);
  return [
    `CONTRATO DE PARTICIPACIÓN EN UTILIDADES`,
    `Referencia ${input.reference} · Versión ${SHARE_CONTRACT_VERSION} · Aceptación electrónica: ${input.acceptedAtIso}`,
    `CLÁUSULA 1. PARTES. PARTICIPANTE: ${input.fullName}, correo ${input.email}, identidad verificada en la plataforma. SOCIEDAD: ${o.companyName}, NIT ${o.companyNit}. La plataforma de CTG One es operada por ${c.platformOperator}, que actúa como intermediario tecnológico, no es parte de este contrato y no recibe ni custodia el dinero del Participante.`,
    `CLÁUSULA 2. OBJETO. La Sociedad reconoce al Participante el derecho económico a recibir el ${percent} de las utilidades de la unidad de negocio «${offer.name} · ${offer.location}», calculadas según la cláusula 6. Este contrato no vende ni transfiere acciones, no hace al Participante socio ni accionista y no le otorga derechos políticos, de voto ni de administración.`,
    `CLÁUSULA 3. APORTE Y PAGO. El aporte del Participante es ${amount} (${formatCOP(input.pricePerPercentCop)} por cada 1 %), fijado por la plataforma. Lo pagará en una sola transferencia a ${input.paymentEntityName}, mediante los datos de pago que muestra la plataforma, incluyendo la referencia ${input.reference}. La transferencia debe hacerse desde una cuenta bancaria de la que el Participante sea titular; no se aceptan consignaciones en efectivo ni pagos de terceros.`,
    `CLÁUSULA 4. RESERVA Y COMPROBANTE. El porcentaje queda reservado por cuarenta y ocho (48) horas desde esta aceptación. El Participante subirá en la plataforma el comprobante de pago dentro de ese plazo; vencido sin comprobante, la reserva caduca sin efecto ni costo para ninguna parte. El comprobante es solo evidencia aportada por el Participante.`,
    `CLÁUSULA 5. CONFIRMACIÓN DEL PAGO. El pago se entiende recibido cuando un administrador de la plataforma verifica en la cuenta bancaria que recibió exactamente ${amount} y lo confirma. Si el valor recibido no coincide con el pactado, el contrato no se perfecciona y los fondos se devolverán al Participante sin descuento por la vía por la cual llegaron. La confirmación deja una constancia operativa de la participación en la plataforma.`,
    `CLÁUSULA 6. BASE DE CÁLCULO Y PAGO DE UTILIDADES. Base de cálculo: ${o.profitBase}. Periodicidad y forma de pago: ${o.paymentPeriodicity}. Si en un período no hay utilidades, no hay pago de utilidades para ese período. Además, ${c.informationRights}.`,
    `CLÁUSULA 7. PLAZO. ${o.term}`,
    `CLÁUSULA 8. NATURALEZA DEL DERECHO Y RIESGO. El pago de utilidades depende de los resultados de la unidad de negocio y no está garantizado: el Participante puede no recibir utilidades y puede perder total o parcialmente su aporte. Ninguna cifra, proyección o rendimiento publicado es una promesa de rentabilidad.`,
    `CLÁUSULA 9. CESIÓN Y SALIDA ANTICIPADA. ${c.transferRestrictions} No existe mercado secundario organizado ni derecho a retiro anticipado, salvo lo que la Sociedad acepte por escrito.`,
    `CLÁUSULA 10. DECLARACIONES DE LA SOCIEDAD. La Sociedad declara que está facultada por decisión societaria válida para celebrar este contrato, que la unidad de negocio descrita existe o se encuentra en desarrollo según la información publicada en la ficha de la oferta, y que no ha comprometido con terceros un porcentaje de las utilidades que le impida cumplir el reconocido en este contrato.`,
    `CLÁUSULA 11. DECLARACIONES DEL PARTICIPANTE. El Participante declara que leyó la información publicada de la oferta (documentos legales, valoración, rendimiento o proyecciones); que entiende los riesgos de la cláusula 8, la liquidez limitada y la ausencia de garantía estatal o de FOGAFÍN; que los recursos con los que paga son de origen lícito; que actúa por cuenta propia; y que ni él ni sus recursos figuran en listas vinculantes o restrictivas como las de la ONU o la OFAC.`,
    `CLÁUSULA 12. COMPENSACIÓN DE LA PLATAFORMA. ${c.platformCompensation}`,
    `CLÁUSULA 13. VINCULACIÓN SOCIETARIA Y CONFLICTO DE INTERÉS. ${SHARE_AFFILIATION_DISCLOSURE}`,
    `CLÁUSULA 14. REVERSO Y DEVOLUCIÓN. Si el pago confirmado debe revertirse por una causa acordada o por orden de autoridad, el porcentaje queda libre y el reintegro se hace directamente desde la cuenta de la sociedad receptora a la cuenta de origen del Participante, dentro de los diez (10) días hábiles siguientes, y el comprobante de esa transferencia se carga en la plataforma como soporte del reverso.`,
    `CLÁUSULA 15. FIRMA ELECTRÓNICA. El Participante firma con su aceptación electrónica en la plataforma, con fecha y hora de Bogotá registradas junto con el texto exacto, su huella digital y la dirección de red (Ley 527 de 1999 y su reglamentación).`,
    `CLÁUSULA 16. LEY Y SOLUCIÓN DE CONTROVERSIAS. Este contrato se rige por las leyes de la República de Colombia; ${c.governingForum}.`,
  ].join('\n\n');
}

export const shareContractSha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

export function buildShareContract(input: ShareContractInput) {
  const text = renderShareContract(input);
  return text ? { version: SHARE_CONTRACT_VERSION, text, sha256: shareContractSha256(text) } : null;
}

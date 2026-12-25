import { createHash } from 'node:crypto';
import { shareOfferings, formatSharePercent } from './share-offerings';
import { formatCOP } from './interest-format';

// Contrato de compraventa de acciones, versión v1.0 (CANDIDATA a validación final del abogado).
// Incorpora el concepto del abogado Andrés Valderrama Cogollo del 25-dic-2026 (aprobado con condiciones): clase de acciones,
// formalización en 10 días hábiles, restricciones de transferencia, foro, saneamiento, condición suspensiva, revelación de
// vinculación societaria, origen de fondos y cuenta propia del comprador. Su condición 4 exige que él valide esta versión
// antes de abrir la primera oferta. Lo que el abogado dejó a cargo de la administración sigue en null: calidad en que vende
// cada sociedad (emisora o cedente, según acta), NIT de las sociedades distintas de Grupo PISÁO y la compensación de la
// plataforma. Mientras alguno siga en null el contrato no se genera y la compra no puede habilitarse (fail closed).
// Precio, porcentaje, referencia y hora los fija el servidor, nunca el navegador. Cambiar el texto exige cambiar la versión;
// la versión aprobada la fija un SUPER_ADMIN en la base de datos.
export const SHARE_CONTRACT_VERSION = 'acciones-v1.0';

type Fact = string | null;

export const SHARE_CONTRACT_COMMON_TERMS: Record<'platformOperator' | 'platformCompensation' | 'formalizationProcedure' | 'transferRestrictions' | 'governingForum', Fact> = {
  platformOperator: 'CTG One Technology S.A.S.',
  // La define la administración. Si no hay comisión, debe decirlo expresamente (no dejarlo vacío).
  platformCompensation: null,
  formalizationProcedure:
    'dentro de los diez (10) días hábiles siguientes a la confirmación del pago, el representante legal de la sociedad cuyas acciones se transfieren inscribirá al Comprador en el Libro de Registro de Accionistas (Ley 1258 de 2008) y le entregará el título o la certificación de inscripción',
  transferRestrictions:
    'Las acciones están sujetas al derecho de preferencia previsto en los estatutos de la sociedad, si lo hay, y a las restricciones propias de una colocación privada. El Vendedor acredita que ese derecho fue renunciado o agotado antes de ofrecer las acciones. El Comprador no podrá ofrecerlas al público en general.',
  governingForum:
    'las partes buscarán un arreglo directo durante quince (15) días calendario; si no lo logran, acudirán a conciliación extrajudicial en derecho (Ley 2220 de 2022) y, en su defecto, a la jurisdicción ordinaria, ante los jueces civiles del domicilio principal de la sociedad vendedora',
};

export type OfferingContractTerms = { sellerName: Fact; sellerNit: Fact; sellerCapacity: Fact; shareClass: Fact };
// Acciones ordinarias nominativas libres de gravámenes (parámetro del abogado). Si los estatutos de una emisora prevén otra clase,
// debe cambiarse aquí y subir la versión. La calidad en que vende cada sociedad (emisora o cedente) sale del acta societaria
// y la fija la administración: por eso sigue en null.
const SHARE_CLASS = 'ordinarias nominativas de capital, libres de gravámenes y limitaciones no reveladas';
const terms = (sellerName: Fact = null, sellerNit: Fact = null): OfferingContractTerms => ({ sellerName, sellerNit, sellerCapacity: null, shareClass: SHARE_CLASS });
export const SHARE_CONTRACT_OFFERING_TERMS: Record<string, OfferingContractTerms> = {
  'pisao-mall-plaza': terms('GRUPO PISÁO FOOD & DRINKS S.A.S.', '902.061.027'),
  'pisao-bocagrande': terms('GRUPO PISÁO FOOD & DRINKS S.A.S.', '902.061.027'),
  // Titularidad por definir: el abogado indica que si las acciones son de otra sociedad, el pago va a la cuenta de esa sociedad.
  'ctg-pub-sincelejo': { sellerName: null, sellerNit: null, sellerCapacity: null, shareClass: null },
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

// Revelación de vinculación societaria exigida por el abogado (cláusula 11). La administración debe confirmar que describe bien a
// todas las sociedades ofrecidas; lo que ya constaba en el contrato de mutuo es la vinculación de Grupo PISÁO con CTG One.
export const SHARE_AFFILIATION_DISCLOSURE =
  'Aviso de vinculación: CTG One Technology S.A.S. (quien opera esta plataforma) y las sociedades cuyas acciones se ofrecen en ella pertenecen al mismo grupo empresarial y comparten fundador, accionista mayoritario y representante legal. ' +
  'Esto es un conflicto de interés: la plataforma no es independiente del Vendedor.';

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
    `CONTRATO DE COMPRAVENTA DE ACCIONES`,
    `Referencia ${input.reference} · Versión ${SHARE_CONTRACT_VERSION} · Aceptación electrónica: ${input.acceptedAtIso}`,
    `CLÁUSULA 1. PARTES. COMPRADOR: ${input.fullName}, correo ${input.email}, identidad verificada en la plataforma. VENDEDOR: ${o.sellerName}, NIT ${o.sellerNit}, quien actúa en calidad de ${o.sellerCapacity}. La plataforma de CTG One es operada por ${c.platformOperator}, que actúa como intermediario tecnológico, no es parte de la compraventa y no recibe ni custodia el dinero del Comprador.`,
    `CLÁUSULA 2. OBJETO. El Vendedor transfiere al Comprador acciones ${o.shareClass} que representan el ${percent} del capital de la sociedad correspondiente a la oferta «${offer.name} · ${offer.location}».`,
    `CLÁUSULA 3. PRECIO Y PAGO. El precio es ${amount} (${formatCOP(input.pricePerPercentCop)} por cada 1 %), fijado por la plataforma. El Comprador lo pagará en una sola transferencia a ${input.paymentEntityName}, mediante los datos de pago que muestra la plataforma, incluyendo la referencia ${input.reference}. La transferencia debe hacerse desde una cuenta bancaria de la que el Comprador sea titular; no se aceptan consignaciones en efectivo ni pagos de terceros.`,
    `CLÁUSULA 4. RESERVA Y COMPROBANTE. El porcentaje queda reservado por cuarenta y ocho (48) horas desde esta aceptación. El Comprador subirá en la plataforma el comprobante de pago dentro de ese plazo; vencido sin comprobante, la reserva caduca sin efecto ni costo para ninguna parte. El comprobante es solo evidencia aportada por el Comprador.`,
    `CLÁUSULA 5. CONFIRMACIÓN DEL PAGO. El pago se entiende recibido cuando un administrador de la plataforma verifica en la cuenta bancaria que recibió exactamente ${amount} y lo confirma. Si el valor recibido no coincide con el pactado, la compraventa no se perfecciona y los fondos se devolverán al Comprador sin descuento por la vía por la cual llegaron.`,
    `CLÁUSULA 6. FORMALIZACIÓN Y CONDICIÓN SUSPENSIVA. La confirmación del pago deja constancia operativa de la participación en la plataforma. La titularidad se formaliza así: ${c.formalizationProcedure}. La calidad de accionista del Comprador queda sujeta a la verificación del pago y a su inscripción en el Libro de Registro de Accionistas; entre la confirmación del pago y la inscripción, su participación se encuentra en trámite de registro. La constancia de la plataforma no reemplaza el libro de registro de accionistas de la sociedad.`,
    `CLÁUSULA 7. RESTRICCIONES DE TRANSFERENCIA. ${c.transferRestrictions}`,
    `CLÁUSULA 8. DECLARACIONES Y GARANTÍAS DEL VENDEDOR. El Vendedor declara y garantiza que es titular legítimo de las acciones o que está facultado para ofrecerlas por decisión societaria válida, que están libres de gravámenes y limitaciones no reveladas, que el derecho de preferencia fue renunciado o agotado, y que responde por el saneamiento de las acciones conforme a la ley.`,
    `CLÁUSULA 9. DECLARACIONES DEL COMPRADOR. El Comprador declara que leyó la información publicada de la oferta (documentos legales, valoración, rendimiento o proyecciones); que entiende que adquirir acciones implica riesgo de pérdida total o parcial del capital, liquidez limitada, posible dilución por futuras emisiones, ausencia de mercado secundario organizado y ausencia de garantía estatal o de FOGAFÍN; que ninguna cifra publicada es una promesa de rentabilidad; que los recursos con los que paga son de origen lícito; que actúa por cuenta propia; y que ni él ni sus recursos figuran en listas vinculantes o restrictivas como las de la ONU o la OFAC.`,
    `CLÁUSULA 10. COMPENSACIÓN DE LA PLATAFORMA. ${c.platformCompensation}`,
    `CLÁUSULA 11. VINCULACIÓN SOCIETARIA Y CONFLICTO DE INTERÉS. ${SHARE_AFFILIATION_DISCLOSURE}`,
    `CLÁUSULA 12. REVERSO Y DEVOLUCIÓN. Si el pago confirmado debe revertirse por una causa acordada o por orden de autoridad, el porcentaje queda libre y el reintegro se hace directamente desde la cuenta de la sociedad receptora a la cuenta de origen del Comprador, dentro de los diez (10) días hábiles siguientes, y el comprobante de esa transferencia se carga en la plataforma como soporte del reverso.`,
    `CLÁUSULA 13. FIRMA ELECTRÓNICA. El Comprador firma con su aceptación electrónica en la plataforma, con fecha y hora de Bogotá registradas junto con el texto exacto, su huella digital y la dirección de red (Ley 527 de 1999 y su reglamentación).`,
    `CLÁUSULA 14. LEY Y SOLUCIÓN DE CONTROVERSIAS. Este contrato se rige por las leyes de la República de Colombia; ${c.governingForum}.`,
  ].join('\n\n');
}

export const shareContractSha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

export function buildShareContract(input: ShareContractInput) {
  const text = renderShareContract(input);
  return text ? { version: SHARE_CONTRACT_VERSION, text, sha256: shareContractSha256(text) } : null;
}

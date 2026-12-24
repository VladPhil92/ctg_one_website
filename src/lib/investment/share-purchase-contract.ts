import { createHash } from 'node:crypto';
import { shareOfferings, formatSharePercent } from './share-offerings';
import { formatCOP } from './interest-format';

// Contrato de compraventa de acciones (BORRADOR para revisión del abogado).
// El código redacta la estructura; los DATOS DE HECHO y las decisiones jurídicas que no puede conocer quedan en null:
// quién vende y en qué calidad, la clase de acciones, el procedimiento de formalización, las restricciones de
// transferencia, la comisión de la plataforma y el foro. Mientras alguno siga en null el contrato no se genera y la
// compra no puede habilitarse (fail closed). Precio, porcentaje, referencia y hora los fija el servidor, nunca el navegador.
// Cambiar el texto exige cambiar la versión; la versión aprobada la fija un SUPER_ADMIN en la base de datos.
export const SHARE_CONTRACT_VERSION = 'acciones-v0-borrador';

type Fact = string | null;

export const SHARE_CONTRACT_COMMON_TERMS: Record<'platformOperator' | 'platformCompensation' | 'formalizationProcedure' | 'transferRestrictions' | 'governingForum', Fact> = {
  platformOperator: 'CTG One Technology S.A.S.',
  platformCompensation: null,
  formalizationProcedure: null,
  transferRestrictions: null,
  governingForum: null,
};

export type OfferingContractTerms = { sellerName: Fact; sellerNit: Fact; sellerCapacity: Fact; shareClass: Fact };
const unset = (): OfferingContractTerms => ({ sellerName: null, sellerNit: null, sellerCapacity: null, shareClass: null });
export const SHARE_CONTRACT_OFFERING_TERMS: Record<string, OfferingContractTerms> = Object.fromEntries(shareOfferings.map(o => [o.id, unset()]));

export function pendingShareContractFields(offeringId: string): string[] {
  const offering = SHARE_CONTRACT_OFFERING_TERMS[offeringId];
  if (!offering) return ['offering'];
  const blank = (v: Fact) => v === null || v.trim() === '';
  return [
    ...Object.entries(SHARE_CONTRACT_COMMON_TERMS).filter(([, v]) => blank(v)).map(([k]) => k),
    ...Object.entries(offering).filter(([, v]) => blank(v)).map(([k]) => `${k}`),
  ];
}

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
    `CLÁUSULA 1. PARTES. COMPRADOR: ${input.fullName}, correo ${input.email}, identidad verificada en la plataforma. VENDEDOR: ${o.sellerName}, NIT ${o.sellerNit}, quien actúa en calidad de ${o.sellerCapacity}. La plataforma de CTG One es operada por ${c.platformOperator}, que actúa como intermediario tecnológico y no es parte de la compraventa.`,
    `CLÁUSULA 2. OBJETO. El Vendedor transfiere al Comprador acciones ${o.shareClass} que representan el ${percent} del capital de la sociedad correspondiente a la oferta «${offer.name} · ${offer.location}».`,
    `CLÁUSULA 3. PRECIO. El precio es ${amount} (${formatCOP(input.pricePerPercentCop)} por cada 1 %), fijado por la plataforma. El Comprador lo pagará en una sola transferencia a ${input.paymentEntityName}, mediante los datos de pago que muestra la plataforma, incluyendo la referencia ${input.reference}.`,
    `CLÁUSULA 4. RESERVA Y COMPROBANTE. El porcentaje queda reservado por cuarenta y ocho (48) horas desde esta aceptación. El Comprador subirá en la plataforma el comprobante de pago dentro de ese plazo; vencido sin comprobante, la reserva caduca sin efecto ni costo para ninguna parte. El comprobante es solo evidencia aportada por el Comprador.`,
    `CLÁUSULA 5. CONFIRMACIÓN DEL PAGO. El pago se entiende recibido cuando un administrador de la plataforma verifica en la cuenta bancaria que recibió exactamente ${amount} y lo confirma. Si el valor recibido no coincide con el pactado, la compraventa no se perfecciona y los fondos se devolverán al Comprador sin descuento por la vía por la cual llegaron.`,
    `CLÁUSULA 6. FORMALIZACIÓN. La confirmación del pago deja constancia operativa de la participación en la plataforma. La titularidad se formaliza así: ${c.formalizationProcedure}. La constancia de la plataforma no reemplaza el libro de registro de accionistas de la sociedad.`,
    `CLÁUSULA 7. RESTRICCIONES DE TRANSFERENCIA. ${c.transferRestrictions}`,
    `CLÁUSULA 8. DECLARACIONES DEL COMPRADOR. El Comprador declara que leyó la información publicada de la oferta (documentos legales, valoración, rendimiento o proyecciones), que entiende que adquirir acciones implica riesgo de pérdida total o parcial del capital y liquidez limitada, y que ninguna cifra publicada es una promesa de rentabilidad.`,
    `CLÁUSULA 9. COMPENSACIÓN DE LA PLATAFORMA. ${c.platformCompensation}`,
    `CLÁUSULA 10. REVERSO. Si el pago confirmado debe revertirse por una causa acordada o por orden de autoridad, el porcentaje queda libre y la devolución se hace por fuera de la plataforma, dejando constancia del reverso.`,
    `CLÁUSULA 11. FIRMA ELECTRÓNICA, LEY Y FORO. El Comprador firma con su aceptación electrónica en la plataforma, con fecha y hora de Bogotá registradas junto con el texto exacto, su huella digital y la dirección de red (Ley 527 de 1999). Foro: ${c.governingForum}.`,
  ].join('\n\n');
}

export const shareContractSha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

export function buildShareContract(input: ShareContractInput) {
  const text = renderShareContract(input);
  return text ? { version: SHARE_CONTRACT_VERSION, text, sha256: shareContractSha256(text) } : null;
}

import { shareOfferings } from '@/lib/investment/share-offerings';

/**
 * Información legal y financiera por oferta de acciones (ficha informativa).
 *
 * Regla de contenido: aquí solo entra lo que Pablo / el equipo legal publique. Todo lo demás queda `null`
 * y la página lo muestra como "Pendiente de publicar". Nunca se infieren valoraciones, ventas ni proyecciones.
 */
export type OfferingStage = 'OPERATING' | 'NOT_DEPLOYED';

export type LegalDocument = { label: string; href: string; asOf: string };
export type Valuation = { amountCop: number; basis: string; asOf: string };
export type SalesFigure = { label: string; value: string; asOf: string };
export type Projection = { assumptions: string; figures: { label: string; value: string }[]; asOf: string };

export type OfferingInfo = {
  /** Sociedad que recibirá el pago cuando exista la compra en línea (regla del propietario). */
  paymentEntity: 'PISÁO' | 'CTG Suites S.A.S.' | 'CTG One Technology S.A.S.';
  /** Razón social de la emisora cuando ya está definida. */
  issuerLegalName: string | null;
  stage: OfferingStage | null;
  documents: LegalDocument[];
  valuation: Valuation | null;
  sales: SalesFigure[];
  projection: Projection | null;
};

const pending = (paymentEntity: OfferingInfo['paymentEntity'], issuerLegalName: string | null = null): OfferingInfo => ({
  paymentEntity, issuerLegalName, stage: null, documents: [], valuation: null, sales: [], projection: null,
});

export const offeringInfo: Record<string, OfferingInfo> = {
  'pisao-mall-plaza': pending('PISÁO'),
  'pisao-bocagrande': pending('PISÁO'),
  'ctg-pub-sincelejo': pending('PISÁO'),
  'ctg-suites-floridablanca': pending('CTG Suites S.A.S.'),
  'worldmakers': pending('CTG One Technology S.A.S.', 'CTG One Technology S.A.S.'),
  'big-day-tota': pending('CTG Suites S.A.S.', 'CTG Suites S.A.S.'),
};

export type InfoSections = { showSales: boolean; showProjection: boolean };

/** Ventas solo para negocios en operación; proyecciones solo para proyectos no desplegados. */
export function infoSections(info: OfferingInfo): InfoSections {
  return { showSales: info.stage === 'OPERATING', showProjection: info.stage === 'NOT_DEPLOYED' };
}

export function getOfferingInfo(id: string) {
  const offer = shareOfferings.find(o => o.id === id);
  const info = offeringInfo[id];
  return offer && info ? { offer, info } : null;
}

/** Los enlaces de documentos solo pueden ser HTTPS o rutas internas. */
export const isSafeDocumentHref = (href: string) => /^https:\/\//.test(href) || /^\/[^/]/.test(href);

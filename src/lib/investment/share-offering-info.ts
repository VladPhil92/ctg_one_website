import { shareOfferings } from '@/lib/investment/share-offerings';

/**
 * Información legal y financiera por oferta de participación en utilidades (ficha informativa).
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
  'pisao-mall-plaza': pending('PISÁO', 'Grupo PISÁO Food & Drinks S.A.S.'),
  'pisao-bocagrande': pending('PISÁO'),
  'ctg-pub-sincelejo': pending('PISÁO'),
  'ctg-suites-floridablanca': pending('CTG Suites S.A.S.'),
  'worldmakers': pending('CTG One Technology S.A.S.', 'CTG One Technology S.A.S.'),
  'big-day-tota': pending('CTG Suites S.A.S.', 'CTG Suites S.A.S.'),
};

/**
 * Documentos públicos de registro que el equipo ya entregó y que se anexan a la ficha desde el código.
 * Son certificados de la Cámara de Comercio con fecha de expedición; son soporte de la sociedad.
 * Los documentos que el superadmin publique en la ficha se suman a estos (no los reemplazan).
 */
const GRUPO_PISAO_DOCS: LegalDocument[] = [
  { label: 'Certificado de existencia y representación legal · Grupo PISÁO Food & Drinks S.A.S. (Cámara de Comercio de Cartagena)', href: '/documents/grupo-pisao/certificado-existencia-representacion-legal-2026-04-28.pdf', asOf: '2026-04-28' },
  { label: 'Certificado de matrícula mercantil · Grupo PISÁO Food & Drinks S.A.S. (Cámara de Comercio de Cartagena)', href: '/documents/grupo-pisao/matricula-mercantil-2026-04-28.pdf', asOf: '2026-04-28' },
];
const CTG_SUITES_DOCS: LegalDocument[] = [
  { label: 'RUT · CTG Suites S.A.S. (DIAN)', href: '/api/dashboard/offering-documents/rut-ctg-suites-2025-11-19', asOf: '2025-11-19' },
];
const registryDocuments: Record<string, LegalDocument[]> = {
  'pisao-mall-plaza': GRUPO_PISAO_DOCS,
  'ctg-suites-floridablanca': CTG_SUITES_DOCS,
  'big-day-tota': CTG_SUITES_DOCS,
};

export type InfoSections = { showSales: boolean; showProjection: boolean };

/** Ventas solo para negocios en operación; proyecciones solo para proyectos no desplegados. */
export function infoSections(info: OfferingInfo): InfoSections {
  return { showSales: info.stage === 'OPERATING', showProjection: info.stage === 'NOT_DEPLOYED' };
}

export function getOfferingInfo(id: string) {
  const offer = shareOfferings.find(o => o.id === id);
  const info = offeringInfo[id];
  return offer && info ? { offer, info: { ...info, documents: [...registryDocuments[id] ?? [], ...info.documents] } } : null;
}

/** Los enlaces de documentos solo pueden ser HTTPS o rutas internas. */
export const isSafeDocumentHref = (href: string) => /^https:\/\//.test(href) || /^\/[^/]/.test(href);

/** Contenido editable de una ficha (lo que el superadmin carga). Espejo de `_share_profile_is_valid` en la base. */
export type OfferingProfileContent = {
  issuerLegalName: string | null;
  stage: OfferingStage | null;
  documents: LegalDocument[];
  valuation: Valuation | null;
  sales: SalesFigure[];
  projection: Projection | null;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, min: number, max: number) => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max ? v.trim() : null;
const date = (v: unknown) => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
const strictHttps = (v: unknown) => typeof v === 'string' && v.length <= 500 && /^https:\/\/[^\s]+$/.test(v) ? v : null;

/**
 * Valida y normaliza el contenido de una ficha. Devuelve null si algo no cumple (fail closed):
 * enlaces solo HTTPS, valoración en pesos enteros, ventas solo si está en operación y proyecciones solo si no está desplegado.
 */
export function parseOfferingProfile(input: unknown): OfferingProfileContent | null {
  if (!isObj(input)) return null;
  const allowed = new Set(['issuerLegalName', 'stage', 'documents', 'valuation', 'sales', 'projection']);
  if (Object.keys(input).some(k => !allowed.has(k))) return null;
  let issuerLegalName: string | null = null;
  if (input.issuerLegalName != null) { issuerLegalName = text(input.issuerLegalName, 3, 200); if (!issuerLegalName) return null; }
  let stage: OfferingStage | null = null;
  if (input.stage != null) { if (input.stage !== 'OPERATING' && input.stage !== 'NOT_DEPLOYED') return null; stage = input.stage; }
  const documents: LegalDocument[] = [];
  if (input.documents != null) {
    if (!Array.isArray(input.documents) || input.documents.length > 20) return null;
    for (const d of input.documents) {
      if (!isObj(d)) return null;
      const label = text(d.label, 1, 120); const href = strictHttps(d.href); const asOf = date(d.asOf);
      if (!label || !href || !asOf) return null;
      documents.push({ label, href, asOf });
    }
  }
  let valuation: Valuation | null = null;
  if (input.valuation != null) {
    const v = input.valuation;
    if (!isObj(v) || typeof v.amountCop !== 'number' || !Number.isSafeInteger(v.amountCop) || v.amountCop <= 0 || v.amountCop > 999_999_999_999_999) return null;
    const basis = text(v.basis, 10, 500); const asOf = date(v.asOf);
    if (!basis || !asOf) return null;
    valuation = { amountCop: v.amountCop, basis, asOf };
  }
  const sales: SalesFigure[] = [];
  if (input.sales != null) {
    if (!Array.isArray(input.sales) || input.sales.length > 20) return null;
    for (const s of input.sales) {
      if (!isObj(s)) return null;
      const label = text(s.label, 1, 120); const value = text(s.value, 1, 120); const asOf = date(s.asOf);
      if (!label || !value || !asOf) return null;
      sales.push({ label, value, asOf });
    }
  }
  let projection: Projection | null = null;
  if (input.projection != null) {
    const p = input.projection;
    if (!isObj(p) || !Array.isArray(p.figures) || p.figures.length > 12) return null;
    const assumptions = text(p.assumptions, 20, 1000); const asOf = date(p.asOf);
    if (!assumptions || !asOf) return null;
    const figures: { label: string; value: string }[] = [];
    for (const f of p.figures) {
      if (!isObj(f)) return null;
      const label = text(f.label, 1, 120); const value = text(f.value, 1, 120);
      if (!label || !value) return null;
      figures.push({ label, value });
    }
    projection = { assumptions, figures, asOf };
  }
  if (projection && stage !== 'NOT_DEPLOYED') return null;
  if (sales.length > 0 && stage !== 'OPERATING') return null;
  return { issuerLegalName, stage, documents, valuation, sales, projection };
}

/**
 * Combina los valores del código con la ficha publicada. Solo lo que el superadmin publicó reemplaza el
 * "Pendiente de publicar"; si la ficha publicada no es válida se ignora por completo.
 */
export function mergePublishedProfile(base: OfferingInfo, published: unknown): OfferingInfo {
  if (published == null) return base;
  const p = parseOfferingProfile(published);
  if (!p) return base;
  return { ...base, issuerLegalName: p.issuerLegalName ?? base.issuerLegalName, stage: p.stage, documents: [...base.documents, ...p.documents.filter(d => !base.documents.some(b => b.href === d.href))], valuation: p.valuation, sales: p.sales, projection: p.projection };
}

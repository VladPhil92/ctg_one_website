// Official CTG One description (provided by the founder, 2026-12). Public About
// content is derived only from these facts. Products are described exclusively as
// "in development for commercial launch": never promote one to LIVE from here;
// public maturity stays governed by src/data/technology-proof.ts.

export type Localized = { es: string; en: string };

export type HoldingCompany = {
  id: string;
  icon: 'gastrobar' | 'beer' | 'security' | 'suites' | 'burger' | 'dental';
  name: string;
  /** Legal entity (razón social) when it differs from the public name. */
  legalName?: string;
  nit?: string;
  kind: Localized;
  website?: string;
};

export const HOLDING_COMPANIES: readonly HoldingCompany[] = [
  {
    id: 'pisao',
    icon: 'gastrobar',
    name: 'PISÁO Gastrobar',
    legalName: 'Grupo PISÁO Food & Drinks S.A.S',
    nit: '902061027',
    kind: { es: 'Empresa', en: 'Company' },
    website: 'pisaogastrobar.com',
  },
  {
    id: 'cartagena-brewery',
    icon: 'beer',
    name: 'Cervecería Cartagena',
    legalName: 'Cervecería Cartagena S.A.S.',
    nit: '901379760',
    kind: { es: 'Empresa · Marca registrada CTG Craft Beer', en: 'Company · Registered brand CTG Craft Beer' },
  },
  {
    id: 'valpi',
    icon: 'security',
    name: 'VALPI Security & QMS',
    legalName: 'VALPI Security & QMS S.A.S.',
    nit: '901883859',
    kind: { es: 'Empresa', en: 'Company' },
  },
  {
    id: 'ctg-suites',
    icon: 'suites',
    name: 'CTG Suites',
    legalName: 'CTG Suites S.A.S.',
    nit: '902009678',
    kind: { es: 'Empresa', en: 'Company' },
  },
  {
    id: 'adictiva',
    icon: 'burger',
    name: 'Adictiva Burger House',
    kind: { es: 'Marca registrada', en: 'Registered brand' },
  },
  // Razón social, NIT and website are intentionally absent: they are not recorded
  // in this repository and must be supplied by the founder before being shown.
  {
    id: 'oralgreen',
    icon: 'dental',
    name: 'Oralgreen Sincelejo',
    kind: { es: 'Empresa · Odontología · Sincelejo', en: 'Company · Dental care · Sincelejo' },
  },
] as const;

/** Entries counted as legal companies vs. registered brands (kind-derived, single source of truth). */
export const HOLDING_COMPANY_COUNT = HOLDING_COMPANIES.length;
export const HOLDING_BRAND_ONLY_COUNT = HOLDING_COMPANIES.filter((c) => c.kind.es.startsWith('Marca')).length;

export type HoldingSector = { id: string; icon: 'food' | 'drinks' | 'hospitality' | 'experiences' | 'safety' | 'hr' | 'tech' | 'health'; label: Localized };

export const HOLDING_SECTORS: readonly HoldingSector[] = [
  { id: 'food', icon: 'food', label: { es: 'Gastronomía', en: 'Gastronomy' } },
  { id: 'drinks', icon: 'drinks', label: { es: 'Bebidas y licores', en: 'Beverages & spirits' } },
  { id: 'hospitality', icon: 'hospitality', label: { es: 'Hospitalidad', en: 'Hospitality' } },
  { id: 'experiences', icon: 'experiences', label: { es: 'Experiencias', en: 'Experiences' } },
  { id: 'safety', icon: 'safety', label: { es: 'Seguridad y salud en el trabajo', en: 'Occupational health & safety' } },
  { id: 'health', icon: 'health', label: { es: 'Salud y odontología', en: 'Health & dental care' } },
  { id: 'hr', icon: 'hr', label: { es: 'Recursos humanos', en: 'Human resources' } },
  { id: 'tech', icon: 'tech', label: { es: 'Tecnología e innovación', en: 'Technology & innovation' } },
] as const;

export type TimelineStep = { id: string; title: Localized; detail: Localized };

export const HOLDING_TIMELINE: readonly TimelineStep[] = [
  {
    id: 'commercial-base',
    title: { es: 'Base comercial', en: 'Commercial base' },
    detail: { es: 'Negocios tradicionales: restaurantes y hoteles.', en: 'Traditional businesses: restaurants and hotels.' },
  },
  {
    id: 'learning-center',
    title: { es: 'Learning Center Virtual', en: 'Virtual Learning Center' },
    detail: {
      es: 'Proyecto educativo del fundador y filósofo Juan Pablo Valderrama Pino.',
      en: 'Educational project of founder and philosopher Juan Pablo Valderrama Pino.',
    },
  },
  {
    id: 'ctgo',
    title: { es: 'Token CTGO · Polygon mainnet', en: 'CTGO token · Polygon mainnet' },
    detail: {
      es: 'Investigación y desarrollo del token que busca ser la criptodivisa eje del ecosistema virtual.',
      en: 'Research and development of the token meant to be the core cryptocurrency of the virtual ecosystem.',
    },
  },
] as const;

export type DevelopmentProduct = { id: string; name: string; icon: 'token' | 'vertice' | 'nvets' | 'trade' | 'obelisco' | 'learning' | 'concierge' | 'ai' | 'game' | 'world'; note?: Localized };

export const DEVELOPMENT_PRODUCTS: readonly DevelopmentProduct[] = [
  { id: 'ctgo', name: 'CTGO', icon: 'token' },
  { id: 'vertice', name: 'Vértice Os', icon: 'vertice' },
  { id: 'nvets', name: 'Nvets App', icon: 'nvets' },
  { id: 'golden-trade-x', name: 'Golden Trade X', icon: 'trade' },
  { id: 'obelisco', name: 'Obelisco Os', icon: 'obelisco' },
  { id: 'mylearning', name: 'MyLearning App', icon: 'learning' },
  { id: 'guest-concierge', name: 'CTG Guest Concierge Os', icon: 'concierge' },
  { id: 'ai-orchestrator', name: 'CTG AI Orchestrator', icon: 'ai' },
  { id: 'world-makers', name: 'World Makers', icon: 'game', note: { es: 'Juego', en: 'Game' } },
  { id: 'blackstone-world', name: 'Blackstone World', icon: 'world' },
] as const;

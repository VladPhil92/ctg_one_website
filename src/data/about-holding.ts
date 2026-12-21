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
  /** Business line, from the holding sector list. */
  sector: Localized;
  /** Extra public fact shown under the name, e.g. a registered brand owned by the company. */
  note?: Localized;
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
    sector: { es: 'Gastronomía', en: 'Gastronomy' },
    website: 'pisaogastrobar.com',
  },
  {
    id: 'cartagena-brewery',
    icon: 'beer',
    name: 'Cervecería Cartagena',
    legalName: 'Cervecería Cartagena S.A.S.',
    nit: '901379760',
    kind: { es: 'Empresa', en: 'Company' },
    sector: { es: 'Bebidas y licores', en: 'Beverages & spirits' },
    note: { es: 'Marca registrada CTG Craft Beer', en: 'Registered brand CTG Craft Beer' },
  },
  {
    id: 'valpi',
    icon: 'security',
    name: 'VALPI Security & QMS',
    legalName: 'VALPI Security & QMS S.A.S.',
    nit: '901883859',
    kind: { es: 'Empresa', en: 'Company' },
    sector: { es: 'Seguridad y salud en el trabajo', en: 'Occupational health & safety' },
  },
  {
    id: 'ctg-suites',
    icon: 'suites',
    name: 'CTG Suites',
    legalName: 'CTG Suites S.A.S.',
    nit: '902009678',
    kind: { es: 'Empresa', en: 'Company' },
    sector: { es: 'Hospitalidad', en: 'Hospitality' },
  },
  {
    id: 'adictiva',
    icon: 'burger',
    name: 'Adictiva Burger House',
    kind: { es: 'Marca registrada', en: 'Registered brand' },
    sector: { es: 'Gastronomía', en: 'Gastronomy' },
  },
  // Razón social, NIT and website are intentionally absent: they are not recorded
  // in this repository and must be supplied by the founder before being shown.
  {
    id: 'oralgreen',
    icon: 'dental',
    name: 'Oralgreen Sincelejo',
    kind: { es: 'Empresa', en: 'Company' },
    sector: { es: 'Odontología · Sincelejo', en: 'Dental care · Sincelejo' },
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

export type TimelineStep = {
  id: string;
  year: number;
  status: 'historical' | 'projected';
  icon: 'beer' | 'hospitality' | 'tech' | 'finance';
  title: Localized;
  events: readonly Localized[];
};

export const HOLDING_TIMELINE: readonly TimelineStep[] = [
  {
    id: 'foundation',
    year: 2024,
    status: 'historical',
    icon: 'beer',
    title: { es: 'Fundación y consolidación', en: 'Foundation and consolidation' },
    events: [
      { es: 'Fundación e integración de proyectos y negocios que operaban en paralelo.', en: 'Foundation and integration of projects and businesses that had been operating in parallel.' },
      { es: 'Consolidación de la misión empresarial en gastronomía, bebidas y licores.', en: 'Consolidation of the business mission in gastronomy, beverages and spirits.' },
      { es: 'CTG Craft Beer obtiene el registro sanitario INVIMA y se inaugura la fábrica de Cervecería Cartagena S.A.S.', en: 'CTG Craft Beer obtains INVIMA sanitary registration and the Cervecería Cartagena S.A.S. brewery opens.' },
    ],
  },
  {
    id: 'hospitality-expansion',
    year: 2025,
    status: 'historical',
    icon: 'hospitality',
    title: { es: 'Diversificación y expansión', en: 'Diversification and expansion' },
    events: [
      { es: 'Desarrollo de Adictiva Burger House.', en: 'Development of Adictiva Burger House.' },
      { es: 'Fundación y operación de CTG Suites a través de una red hotelera en Cartagena con más de 30 unidades habitacionales.', en: 'Foundation and operation of CTG Suites through a hospitality network in Cartagena with more than 30 accommodation units.' },
    ],
  },
  {
    id: 'technology-holding',
    year: 2026,
    status: 'historical',
    icon: 'tech',
    title: { es: 'Gastronomía y tecnología', en: 'Gastronomy and technology' },
    events: [
      { es: 'Lanzamiento de PISÁO Gastrobar.', en: 'Launch of PISÁO Gastrobar.' },
      { es: 'Despliegue de CTG One Technology como holding tecnológico.', en: 'Rollout of CTG One Technology as a technology holding company.' },
    ],
  },
  {
    id: 'financial-roadmap',
    year: 2027,
    status: 'projected',
    icon: 'finance',
    title: { es: 'Expansión financiera digital', en: 'Digital financial expansion' },
    events: [
      { es: 'Tarjetas de pago.', en: 'Payment cards.' },
      { es: 'Billetera digital.', en: 'Digital wallet.' },
      { es: 'Ahorros digitales.', en: 'Digital savings.' },
      { es: 'Planes de inversión digital.', en: 'Digital investment plans.' },
    ],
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

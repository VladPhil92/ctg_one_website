import { DASHBOARD_SERVICES, type DashboardServiceStatus } from '@/config/dashboard-services';
import { ECOSYSTEM_TECHNOLOGY_UNITS } from '@/data/ecosystem-technology';
import { ECOSYSTEM_PROCESSES } from '@/data/ecosystem-processes';
import { getCapabilityProof, getPublicProofStatus } from '@/data/technology-proof';
import { CTG_WALLET_URL, VERTICE_URL } from '@/lib/constants';

/**
 * Public catalog behind /products: every product or service the site already
 * presents, grouped by the sector nodes of the home ecosystem core and by the
 * company or brand that develops it.
 *
 * Rules:
 *  - Nothing here is new content. Names, links and descriptions come from the
 *    existing site registries (dashboard services, ecosystem technology units,
 *    ecosystem processes and the public pages themselves).
 *  - Maturity is never written by hand: it is resolved from the same registries
 *    that govern the rest of the site (`technology-proof`, dashboard services,
 *    ecosystem technology units), so the catalog cannot promote anything.
 *  - Brands whose digital offering does not exist yet are listed with an
 *    explicit "coming soon" state instead of invented features.
 */

export type CatalogStatus = DashboardServiceStatus;

export type CatalogOffering = {
  id: string;
  nameEs: string;
  nameEn: string;
  descriptionEs: string;
  descriptionEn: string;
  href?: string;
  ctaEs?: string;
  ctaEn?: string;
  status: CatalogStatus;
};

export type CatalogBrand = {
  id: string;
  name: string;
  /** Operating-business line, already used in the ecosystem registries. */
  lineEs?: string;
  lineEn?: string;
  icon?: string;
  offerings: CatalogOffering[];
};

export type CatalogSector = {
  /** Same slug as the home ecosystem node and `/ecosystem/process/[slug]`. */
  id: string;
  labelEs: string;
  labelEn: string;
  titleEs: string;
  titleEn: string;
  processHref?: string;
  brands: CatalogBrand[];
};

const serviceStatus = (id: string): CatalogStatus => {
  const service = DASHBOARD_SERVICES.find((item) => item.id === id);
  if (!service) throw new Error(`Unknown dashboard service: ${id}`);
  return service.status;
};

const unitStatus = (id: string): CatalogStatus => {
  const unit = ECOSYSTEM_TECHNOLOGY_UNITS.find((item) => item.id === id);
  if (!unit) throw new Error(`Unknown ecosystem technology unit: ${id}`);
  return unit.status;
};

const unit = (id: string) => {
  const found = ECOSYSTEM_TECHNOLOGY_UNITS.find((item) => item.id === id);
  if (!found) throw new Error(`Unknown ecosystem technology unit: ${id}`);
  return found;
};

const BRANDS = {
  ctgOne: { id: 'ctg-one', name: 'CTG One Technology', icon: '/images/logo/ctg-one-coin-icon.png' },
} as const;

/** Business units that operate today, but whose digital platform is not live. */
const businessOffering = (id: string, href?: string, ctaEs?: string, ctaEn?: string): CatalogOffering => {
  const business = unit(id);
  return {
    id: `unit-${id}`,
    nameEs: business.businessEs,
    nameEn: business.businessEn,
    descriptionEs: business.currentStateEs,
    descriptionEn: business.currentStateEn,
    href,
    ctaEs,
    ctaEn,
    status: unitStatus(id),
  };
};

export const PRODUCT_CATALOG: CatalogSector[] = [
  {
    id: 'ai',
    labelEs: 'Estrategia de IA',
    labelEn: 'AI Strategy',
    titleEs: '',
    titleEn: '',
    brands: [
      {
        ...BRANDS.ctgOne,
        offerings: [
          {
            id: 'ai-platform',
            nameEs: 'Plataforma de IA',
            nameEn: 'AI platform',
            descriptionEs: 'Arquitectura de IA gobernada: conocimiento contextual, evaluación reproducible, automatización y futuros agentes, con la madurez pública separada de la visión.',
            descriptionEn: 'Governed AI architecture: contextual knowledge, reproducible evaluation, automation and future agents, with public maturity kept separate from vision.',
            href: '/ai',
            ctaEs: 'Explorar plataforma de IA',
            ctaEn: 'Explore AI platform',
            status: getPublicProofStatus(getCapabilityProof('ai-layer')),
          },
          {
            id: 'knowledge',
            nameEs: 'CTG Knowledge',
            nameEn: 'CTG Knowledge',
            descriptionEs: 'Inteligencia institucional basada en conocimiento autorizado, trazable y consultable.',
            descriptionEn: 'Institutional intelligence built on authorized, traceable and searchable knowledge.',
            href: '/knowledge',
            ctaEs: 'Consultar Knowledge',
            ctaEn: 'Open Knowledge',
            status: serviceStatus('knowledge'),
          },
        ],
      },
    ],
  },
  {
    id: 'fintech',
    labelEs: 'Fintech',
    labelEn: 'Fintech',
    titleEs: '',
    titleEn: '',
    brands: [
      {
        ...BRANDS.ctgOne,
        offerings: [
          {
            id: 'wallet',
            nameEs: 'CTG One Wallet',
            nameEn: 'CTG One Wallet',
            descriptionEs: 'Consulta saldo COP y actividad desde tu cuenta CTG One; los activos Polygon requieren un vínculo verificado y lectura disponible.',
            descriptionEn: 'View your COP balance and activity from your CTG One account; Polygon assets require a verified link and an available read.',
            href: CTG_WALLET_URL,
            ctaEs: 'Abrir Wallet',
            ctaEn: 'Open Wallet',
            status: serviceStatus('wallet'),
          },
          {
            id: 'token',
            nameEs: 'CTG One Token (CTGO)',
            nameEn: 'CTG One Token (CTGO)',
            descriptionEs: 'Propuesta, utilidad, documentación y evolución del activo digital del ecosistema.',
            descriptionEn: 'Proposal, utility, documentation and evolution of the ecosystem’s digital asset.',
            href: '/ctgotoken',
            ctaEs: 'Explorar Token',
            ctaEn: 'Explore Token',
            status: serviceStatus('token'),
          },
          {
            id: 'rewards',
            nameEs: 'CTG Rewards',
            nameEn: 'CTG Rewards',
            descriptionEs: 'Cuenta off-chain e historial auditable de puntos. La infraestructura se está desplegando; acumulación y redención comercial aún no están activas.',
            descriptionEn: 'Off-chain account and auditable points history. Infrastructure is being deployed; commercial accrual and redemption are not active yet.',
            href: '/rewards',
            ctaEs: 'Ver desarrollo',
            ctaEn: 'View development',
            status: serviceStatus('rewards'),
          },
        ],
      },
      {
        id: 'vantage',
        name: 'Vantage Libranza Plus',
        lineEs: unit('credits').businessEs,
        lineEn: unit('credits').businessEn,
        offerings: [businessOffering('credits', '/ecosystem/process/fintech', 'Ver proceso Fintech', 'View Fintech process')],
      },
    ],
  },
  {
    id: 'commerce',
    labelEs: 'Comercio',
    labelEn: 'Commerce',
    titleEs: '',
    titleEn: '',
    brands: [
      {
        id: 'pisao',
        name: 'PISÁO Gastrobar',
        lineEs: unit('gastrobar').businessEs,
        lineEn: unit('gastrobar').businessEn,
        icon: '/images/logo/pisao-gastrobar-icon.png',
        offerings: [
          {
            id: 'pisao-gastrobar',
            nameEs: 'PISÁO Gastrobar',
            nameEn: 'PISÁO Gastrobar',
            descriptionEs: 'Gastrobar contemporáneo de carácter caribeño y urbano en la Terraza Panorámica del C.C. Mall Plaza Cartagena.',
            descriptionEn: 'Contemporary Caribbean-urban gastrobar on the Panoramic Terrace of C.C. Mall Plaza Cartagena.',
            href: 'https://pisaogastrobar.com',
            ctaEs: 'Explorar PISÁO',
            ctaEn: 'Explore PISÁO',
            status: serviceStatus('pisao'),
          },
        ],
      },
      {
        id: 'bechara',
        name: 'Bechara Real Estate',
        lineEs: unit('realestate').businessEs,
        lineEn: unit('realestate').businessEn,
        icon: '/images/logo/bechara-icon.png',
        offerings: [businessOffering('realestate')],
      },
    ],
  },
  {
    id: 'hospitality',
    labelEs: 'Hospitalidad',
    labelEn: 'Hospitality',
    titleEs: '',
    titleEn: '',
    brands: [
      {
        id: 'ctg-suites',
        name: 'CTG Suites',
        lineEs: unit('hospitality').businessEs,
        lineEn: unit('hospitality').businessEn,
        offerings: [businessOffering('hospitality')],
      },
      {
        id: 'guest-logistics',
        name: 'Guest Logistics Concierge',
        lineEs: unit('guestlogistics').businessEs,
        lineEn: unit('guestlogistics').businessEn,
        icon: '/images/logo/guest-logistics-icon.png',
        offerings: [businessOffering('guestlogistics')],
      },
    ],
  },
  {
    id: 'education',
    labelEs: 'Educación',
    labelEn: 'Education',
    titleEs: '',
    titleEn: '',
    brands: [
      {
        id: 'jp-valderrama',
        name: 'JP Valderrama',
        icon: '/images/logo/valderrama-icon.png',
        offerings: [
          {
            id: 'jp-valderrama',
            nameEs: 'JP Valderrama',
            nameEn: 'JP Valderrama',
            descriptionEs: 'Filosofía, conferencias, libros, ideas, proyectos, contenidos académicos y asesorías institucionales.',
            descriptionEn: 'Philosophy, talks, books, ideas, projects, academic content and institutional advisory.',
            href: '/jpvalderrama',
            ctaEs: 'Explorar JP Valderrama',
            ctaEn: 'Explore JP Valderrama',
            status: serviceStatus('education-jp'),
          },
          {
            id: 'learning-center',
            nameEs: 'Valderrama Learning Center',
            nameEn: 'Valderrama Learning Center',
            descriptionEs: 'Tutorías privadas, refuerzo, preparación de exámenes y servicios educativos para familias.',
            descriptionEn: 'Private tutoring, reinforcement, exam preparation and educational services for families.',
            href: '/jpvalderrama/learningcenter',
            ctaEs: 'Abrir Learning Center',
            ctaEn: 'Open Learning Center',
            status: serviceStatus('learning-center'),
          },
          {
            id: 'learning-center-app',
            nameEs: 'Valderrama Learning Center App',
            nameEn: 'Valderrama Learning Center App',
            descriptionEs: 'Plataforma educativa en preparación: búsqueda de profesores, reservas simuladas y controles de protección para familias.',
            descriptionEn: 'Educational marketplace in development: specialist tutors, simulated scheduling and family safeguarding controls.',
            href: '/valderrama-learning-center',
            ctaEs: 'Explorar demostración',
            ctaEn: 'Explore demo',
            status: serviceStatus('learning-center-marketplace'),
          },
        ],
      },
      {
        id: 'valderrama-school',
        name: 'Valderrama International School',
        lineEs: unit('education').businessEs,
        lineEn: unit('education').businessEn,
        icon: '/images/logo/valderrama-icon.png',
        offerings: [businessOffering('education', 'https://valderramainternationalschool.com', 'Visitar sitio', 'Visit site')],
      },
      {
        ...BRANDS.ctgOne,
        offerings: [
          {
            id: 'world-makers',
            nameEs: 'World Makers',
            nameEn: 'World Makers',
            descriptionEs: 'Videojuego de aventura ecofuturista que integra exploración, construcción, ciencia y aprendizaje en una experiencia interactiva.',
            descriptionEn: 'An eco-futurist adventure game combining exploration, building, science and learning in an interactive experience.',
            href: 'https://worldmakers.ctgone.com',
            ctaEs: 'Explorar World Makers',
            ctaEn: 'Explore World Makers',
            status: serviceStatus('world-makers'),
          },
        ],
      },
    ],
  },
  {
    id: 'health',
    labelEs: 'Salud',
    labelEn: 'Health',
    titleEs: '',
    titleEn: '',
    brands: [
      {
        id: 'nvet',
        name: 'New Vets Care App',
        lineEs: unit('veterinary').businessEs,
        lineEn: unit('veterinary').businessEn,
        icon: '/images/logo/nvet-care-icon.png',
        offerings: [
          {
            id: 'nvet',
            nameEs: 'New Vets Care App',
            nameEn: 'New Vets Care App',
            descriptionEs: 'Atención veterinaria, mascotas, citas, seguimiento, mensajería y acceso a la red New Vets Care App.',
            descriptionEn: 'Veterinary care, pets, appointments, follow-up, messaging and access to the New Vets Care App network.',
            href: '/nvetcareapp',
            ctaEs: 'Explorar New Vets Care App',
            ctaEn: 'Explore New Vets Care App',
            status: serviceStatus('nvet'),
          },
        ],
      },
      {
        id: 'oralgreen',
        name: 'Oralgreen',
        lineEs: unit('dental').businessEs,
        lineEn: unit('dental').businessEn,
        icon: '/images/logo/oralgreen-icon.png',
        offerings: [
          {
            ...businessOffering('dental'),
            descriptionEs: 'Atención odontológica integral con sede en Sincelejo. ' + unit('dental').currentStateEs,
            descriptionEn: 'Comprehensive dental care based in Sincelejo. ' + unit('dental').currentStateEn,
          },
        ],
      },
    ],
  },
  {
    id: 'legal',
    labelEs: 'Legal',
    labelEn: 'Legal',
    titleEs: '',
    titleEn: '',
    brands: [
      {
        id: 'legalyst',
        name: 'Legalyst Consultores',
        lineEs: unit('legal').businessEs,
        lineEn: unit('legal').businessEn,
        offerings: [
          {
            ...businessOffering('legal', 'https://legalystconsultores.com', 'Visitar sitio', 'Visit site'),
            descriptionEs: 'Conciliación, asesoría jurídica y servicios de marcas. ' + unit('legal').currentStateEs,
            descriptionEn: 'Conciliation, legal advice and trademark services. ' + unit('legal').currentStateEn,
          },
        ],
      },
    ],
  },
  {
    id: 'beer',
    labelEs: 'Cerveza',
    labelEn: 'Craft Beer',
    titleEs: '',
    titleEn: '',
    brands: [
      {
        id: 'ctg-craft-beer',
        name: 'CTG Craft Beer',
        lineEs: unit('craftbeer').businessEs,
        lineEn: unit('craftbeer').businessEn,
        icon: '/images/logo/ctg-craft-beer-icon.png',
        offerings: [
          {
            id: 'craft-beer',
            nameEs: 'CTG Craft Beer',
            nameEn: 'CTG Craft Beer',
            descriptionEs: 'Portafolio de cerveza artesanal nacido en Cartagena y conectado a la infraestructura digital de CTG One.',
            descriptionEn: 'A Cartagena-born craft beer portfolio connected to CTG One’s digital infrastructure.',
            href: '/craft-beer',
            ctaEs: 'Explorar Craft Beer',
            ctaEn: 'Explore Craft Beer',
            status: serviceStatus('craft-beer'),
          },
          {
            id: 'investment',
            nameEs: 'CTG Craft Beer Inversión',
            nameEn: 'CTG Craft Beer Investment',
            descriptionEs: 'Participa en lotes productivos y sigue capital, producción, comercialización y liquidaciones.',
            descriptionEn: 'Take part in production batches and follow capital, production, commercialization and settlements.',
            href: '/inversion',
            ctaEs: 'Conocer inversión',
            ctaEn: 'Learn about investment',
            status: serviceStatus('investment'),
          },
        ],
      },
    ],
  },
  {
    id: 'civic',
    labelEs: 'Tecnología cívica',
    labelEn: 'Civic technology',
    titleEs: '',
    titleEn: '',
    brands: [
      {
        id: 'vertice',
        name: 'VÉRTICE',
        offerings: [
          {
            id: 'vertice',
            nameEs: 'VÉRTICE OS',
            nameEn: 'VÉRTICE OS',
            descriptionEs: 'Inteligencia ciudadana para reportar, proponer, deliberar, seguir resultados y construir reputación cívica verificable.',
            descriptionEn: 'Civic intelligence to report, propose, deliberate, follow outcomes and build verifiable civic reputation.',
            href: VERTICE_URL,
            ctaEs: 'Explorar VÉRTICE',
            ctaEn: 'Explore VÉRTICE',
            status: serviceStatus('vertice'),
          },
        ],
      },
    ],
  },
].map((sector) => {
  const process = ECOSYSTEM_PROCESSES.find((item) => item.slug === sector.id);
  return {
    ...sector,
    titleEs: process?.titleEs ?? sector.titleEs,
    titleEn: process?.titleEn ?? sector.titleEn,
    processHref: process ? `/ecosystem/process/${process.slug}` : undefined,
  };
});

export const PRODUCT_CATALOG_OFFERING_COUNT = PRODUCT_CATALOG.reduce(
  (total, sector) => total + sector.brands.reduce((sum, brand) => sum + brand.offerings.length, 0),
  0,
);

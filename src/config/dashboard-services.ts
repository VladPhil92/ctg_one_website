import type { FunnelServiceKey } from '@/lib/analytics/funnel';
import { getCapabilityProof, getPublicProofStatus, type PublicProofStatus } from '@/data/technology-proof';

export type DashboardServiceGroup = 'finance' | 'care' | 'knowledge' | 'education';
export type DashboardServiceStatus = PublicProofStatus | 'ACCOUNT' | 'PILOT' | 'DEVELOPMENT' | 'CONSOLIDATION';

export type DashboardService = {
  id: string;
  code: string;
  title: string;
  description: string;
  descriptionEn?: string;
  href: string;
  cta: string;
  group: DashboardServiceGroup;
  status: DashboardServiceStatus;
  serviceKey?: FunnelServiceKey;
  aliases?: readonly string[];
  publicHref?: string;
  publicCta?: string;
  publicCtaEn?: string;
  secondaryAction?: {
    label: string;
    href: string;
  };
};

export const DASHBOARD_SERVICE_GROUPS: ReadonlyArray<{
  id: DashboardServiceGroup;
  label: string;
  description: string;
}> = [
  { id: 'finance', label: 'Capital e identidad', description: 'Wallet, inversión e identidad verificable bajo una sola cuenta CTG One.' },
  { id: 'care', label: 'Aplicaciones y productos', description: 'Productos y experiencias operativas conectadas al ecosistema CTG One.' },
  { id: 'knowledge', label: 'Conocimiento y tecnología', description: 'Inteligencia, activos digitales y capas de conocimiento institucional.' },
  { id: 'education', label: 'Educación', description: 'Contenido académico, servicios educativos y biblioteca personal.' },
] as const;

const walletStatus = getPublicProofStatus(getCapabilityProof('wallet-account'));
const rewardsStatus = getPublicProofStatus(getCapabilityProof('rewards-foundation'));
const investmentStatus = getPublicProofStatus(getCapabilityProof('investment-platform'));
const tokenStatus = getPublicProofStatus(getCapabilityProof('web3'));
const knowledgeStatus = getPublicProofStatus(getCapabilityProof('ctg-knowledge-v01'));
const verticeStatus = getPublicProofStatus(getCapabilityProof('vertice-federation'));

export const DASHBOARD_SERVICES: readonly DashboardService[] = [
  { id: 'world-makers', code: 'GAM-13', title: 'World Makers', description: 'Videojuego de aventura ecofuturista que integra exploración, construcción, ciencia y aprendizaje en una experiencia interactiva.', descriptionEn: 'An eco-futurist adventure game combining exploration, building, science and learning in an interactive experience.', href: 'https://worldmakers.ctgone.com', cta: 'Explorar World Makers', group: 'education', status: 'DEVELOPMENT', publicHref: 'https://worldmakers.ctgone.com', publicCta: 'Explorar World Makers', publicCtaEn: 'Explore World Makers' },
  { id: 'wallet', code: 'FIN-01', title: 'CTG One Wallet', description: 'Consulta saldo COP y actividad; los activos Polygon requieren un vínculo verificado y lectura disponible.', descriptionEn: 'Review COP balance and activity; Polygon assets require a verified link and available reading.', href: '/dashboard/wallet', cta: 'Abrir Wallet', group: 'finance', status: walletStatus, serviceKey: 'wallet', aliases: ['/dashboard/depositos'], publicHref: 'https://wallet.ctgone.com', publicCta: 'Abrir Wallet', publicCtaEn: 'Open Wallet', secondaryAction: { label: 'Añadir fondos', href: '/dashboard/depositos' } },
  { id: 'vantage-credit', code: 'CRD-15', title: 'Créditos Vantage', description: 'Crédito por libranza hasta $150.000.000 según estudio, para pensionados y docentes del sector público, en convenio con Vantage Libranza Plus.', descriptionEn: 'Payroll and pension loans of up to COP 150,000,000 subject to assessment, for pensioners and public school teachers, with Vantage Libranza Plus.', href: '/dashboard/creditos', cta: 'Solicitar estudio', group: 'finance', status: 'DEVELOPMENT', publicHref: '/credito-vantage', publicCta: 'Ver requisitos', publicCtaEn: 'View requirements' },
  { id: 'investment', code: 'INV-02', title: 'CTG Craft Beer Inversión', description: 'Participa en lotes productivos y sigue capital, producción, comercialización y liquidaciones.', descriptionEn: 'Explore production batches and track capital, production, sales and settlement. Funding is subject to availability.', href: '/inversion/app', cta: 'Abrir inversión', group: 'finance', status: investmentStatus, serviceKey: 'investment', aliases: ['/dashboard/inversion'], publicHref: '/inversion', publicCta: 'Conocer inversión', publicCtaEn: 'Explore investment' },
  { id: 'identity', code: 'ID-03', title: 'Identidad CTG One', description: 'Gestiona KYC, permisos financieros y los vínculos de identidad que protegen el ecosistema.', href: '/dashboard/kyc', cta: 'Gestionar identidad', group: 'finance', status: 'ACCOUNT', serviceKey: 'identity' },
  { id: 'craft-beer', code: 'BRW-04', title: 'CTG Craft Beer', description: 'Explora el portafolio de cerveza artesanal, la marca y su operación productiva en Cartagena.', href: '/craft-beer', cta: 'Explorar Craft Beer', group: 'care', status: 'LIVE', serviceKey: 'craft_beer', publicHref: '/craft-beer', publicCta: 'Explorar Craft Beer' },
  { id: 'pisao', code: 'FNB-12', title: 'PISÁO Gastrobar', description: 'Gastrobar contemporáneo de carácter caribeño y urbano en la Terraza Panorámica del C.C. Mall Plaza Cartagena.', descriptionEn: 'Contemporary Caribbean gastrobar at Mall Plaza Cartagena’s panoramic terrace.', href: 'https://pisaogastrobar.com', cta: 'Explorar PISÁO', group: 'care', status: 'LIVE', publicHref: 'https://pisaogastrobar.com', publicCta: 'Explorar PISÁO', publicCtaEn: 'Explore PISÁO' },
  { id: 'nvet', code: 'VET-05', title: 'New Vets Care App', description: 'Atención veterinaria, mascotas, citas, seguimiento, mensajería y acceso a la red New Vets Care App.', href: '/nvetcareapp', cta: 'Explorar New Vets Care App', group: 'care', status: 'DEVELOPMENT', serviceKey: 'nvet', publicHref: '/nvetcareapp', publicCta: 'Explorar New Vets Care App' },
  { id: 'vertice', code: 'CIV-04', title: 'VÉRTICE OS', description: 'Inteligencia ciudadana para reportar, proponer, deliberar, seguir resultados y construir reputación cívica verificable.', href: 'https://vertice.ctgone.com/auth/ctgone/start', cta: 'Entrar con CTG One', group: 'care', status: verticeStatus, serviceKey: 'vertice', publicHref: 'https://vertice.ctgone.com', publicCta: 'Explorar VÉRTICE' },
  { id: 'token', code: 'TKN-06', title: 'CTG One Token', description: 'Consulta la propuesta, utilidad, documentación y evolución del activo digital del ecosistema.', descriptionEn: 'Review the digital asset’s intended utility, documentation and development.', href: '/ctgotoken', cta: 'Explorar Token', group: 'knowledge', status: tokenStatus, serviceKey: 'token', publicHref: '/ctgotoken', publicCta: 'Explorar Token', publicCtaEn: 'Explore token' },
  { id: 'knowledge', code: 'KNW-07', title: 'CTG Knowledge', description: 'Inteligencia institucional basada en conocimiento autorizado, trazable y consultable.', descriptionEn: 'Institutional intelligence based on authorized, traceable and searchable knowledge.', href: '/knowledge', cta: 'Consultar Knowledge', group: 'knowledge', status: knowledgeStatus, serviceKey: 'knowledge', publicHref: '/knowledge', publicCta: 'Consultar Knowledge', publicCtaEn: 'Explore Knowledge' },
  { id: 'education-jp', code: 'EDU-08', title: 'JP Valderrama', description: 'Filosofía, conferencias, libros, ideas, proyectos, contenidos académicos y asesorías institucionales.', descriptionEn: 'Philosophy, lectures, books, ideas, projects, academic content and institutional consulting.', href: '/jpvalderrama', cta: 'Explorar JP Valderrama', group: 'education', status: 'LIVE', serviceKey: 'education_jp', publicHref: '/jpvalderrama', publicCta: 'Explorar JP Valderrama', publicCtaEn: 'Explore JP Valderrama' },
  { id: 'learning-center', code: 'EDU-09', title: 'Valderrama Learning Center', description: 'Tutorías privadas, refuerzo, preparación de exámenes y servicios educativos para familias.', descriptionEn: 'Private tutoring, learning support, test preparation and education services for families.', href: '/jpvalderrama/learningcenter', cta: 'Abrir Learning Center', group: 'education', status: 'LIVE', serviceKey: 'education_learning_center', publicHref: '/jpvalderrama/learningcenter', publicCta: 'Abrir Learning Center', publicCtaEn: 'Open Learning Center' },
  { id: 'learning-center-marketplace', code: 'EDU-14', title: 'Valderrama Learning Center App', description: 'Plataforma educativa en preparación: búsqueda de profesores, reservas simuladas y controles de protección para familias.', descriptionEn: 'Educational marketplace in development: specialist tutors, simulated scheduling and family safeguarding controls.', href: '/valderrama-learning-center', cta: 'Explorar demostración', group: 'education', status: 'DEVELOPMENT', publicHref: '/valderrama-learning-center', publicCta: 'Explorar demostración', publicCtaEn: 'Explore demo' },
  { id: 'education-library', code: 'LIB-10', title: 'Mi Educación', description: 'Biblioteca privada de cursos, conferencias, libros, clases, recursos y servicios educativos adquiridos.', href: '/dashboard/educacion', cta: 'Abrir mi biblioteca', group: 'education', status: 'ACCOUNT', serviceKey: 'education_library' },
  { id: 'rewards', code: 'RWD-11', title: 'CTG Rewards', description: 'Cuenta off-chain e historial auditable de puntos. Foundation v1 está desplegando la infraestructura; acumulación y redención comercial aún no están activas.', descriptionEn: 'Account and auditable points history in development; commercial earning and redemption are not active yet.', href: '/dashboard/rewards', cta: 'Abrir Rewards', group: 'care', status: rewardsStatus, serviceKey: 'rewards', publicHref: '/rewards', publicCta: 'Ver desarrollo', publicCtaEn: 'View development' },
] as const;

export const PUBLIC_ECOSYSTEM_SERVICES = DASHBOARD_SERVICES.filter((service) => Boolean(service.publicHref));

export const DASHBOARD_SERVICE_ROUTES: ReadonlyArray<{ prefix: string; serviceKey: FunnelServiceKey }> = DASHBOARD_SERVICES.flatMap((service) => {
  if (!service.serviceKey) return [];
  return [service.href, ...(service.aliases ?? [])].map((prefix) => ({ prefix, serviceKey: service.serviceKey as FunnelServiceKey }));
}).sort((left, right) => right.prefix.length - left.prefix.length);

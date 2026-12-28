export type Locale = 'en' | 'es';

type Pair = { en: string; es: string };

// Manually curated terminology for CTG One. No runtime machine translation.
export const PHRASES: Pair[] = [
  { en: 'Home', es: 'Inicio' },
  { en: 'About', es: 'Nosotros' },
  { en: 'Technology', es: 'Tecnología' },
  { en: 'Products', es: 'Productos' },
  { en: 'Ecosystem', es: 'Ecosistema' },
  { en: 'Investment', es: 'Inversión' },
  { en: 'Rewards', es: 'Recompensas' },
  { en: 'Contact', es: 'Contacto' },
  { en: 'Credit', es: 'Créditos' },
  { en: 'All products and services', es: 'Todos los productos y servicios' },
  { en: 'AI', es: 'IA' },
  { en: 'Navigation', es: 'Navegación' },
  { en: 'Platforms', es: 'Plataformas' },
  { en: 'Privacy Policy', es: 'Política de privacidad' },
  { en: 'My Account', es: 'Mi Cuenta' },
  { en: 'Sign In', es: 'Iniciar Sesión' },
  { en: 'Create Account', es: 'Crear Cuenta' },
  { en: 'Sign out', es: 'Cerrar sesión' },
  { en: 'See more', es: 'Ver más' },
  { en: 'Loading...', es: 'Cargando...' },

  { en: 'Technology built for', es: 'Tecnología creada para' },
  { en: 'real businesses.', es: 'negocios reales.' },
  { en: 'Built and tested inside our own companies.', es: 'Creada y probada dentro de nuestras propias empresas.' },
  { en: 'Meet our businesses', es: 'Conoce nuestros negocios' },
  { en: 'Talk to us', es: 'Hablemos' },
  { en: 'Business Units', es: 'Unidades de negocio' },
  { en: 'Operating Businesses', es: 'Negocios operativos' },
  { en: 'One', es: 'Una' },
  { en: 'Shared Technology', es: 'Tecnología compartida' },
  { en: 'Founded', es: 'Fundada' },
  { en: 'Headquarters', es: 'Sede principal' },
  { en: 'Offices', es: 'Sedes' },

  { en: 'About CTG One', es: 'Sobre CTG One' },
  { en: 'Technology Built for', es: 'Tecnología construida para' },
  { en: 'Our Own Businesses', es: 'Nuestras propias empresas' },
  { en: 'Founded in 2024 in Cartagena, Colombia, CTG One Technology builds and runs the software behind its own companies. Each business gives us a real place to design, test, launch and keep improving what we build.', es: 'Fundada en 2024 en Cartagena, Colombia, CTG One Technology crea y opera el software detrás de sus propias empresas. Cada negocio nos da un lugar real donde diseñar, probar, lanzar y seguir mejorando lo que construimos.' },
  { en: 'Proprietary Software', es: 'Software propietario' },
  { en: 'AI & Automation', es: 'IA y automatización' },
  { en: 'Shared Digital Infrastructure', es: 'Infraestructura digital compartida' },
  { en: 'Business-Embedded Development', es: 'Desarrollo integrado al negocio' },
  { en: 'Continuous Improvement', es: 'Mejora continua' },

  { en: 'What We Build', es: 'Lo que construimos' },
  { en: 'Software for', es: 'Software para' },
  { en: 'real operations', es: 'operaciones reales' },
  { en: 'Software Engineering', es: 'Ingeniería de software' },
  { en: 'Platforms, Data & Infrastructure', es: 'Plataformas, datos e infraestructura' },
  { en: 'Embedded Product Development', es: 'Desarrollo de producto integrado' },
  { en: 'We build the software and digital tools our businesses run on — connecting operations, organizing information, automating tasks and managing accounts. We only call something available once it actually works.', es: 'Creamos el software y las herramientas digitales sobre los que funcionan nuestros negocios: conectamos operaciones, organizamos información, automatizamos tareas y gestionamos cuentas. Solo decimos que algo está disponible cuando realmente funciona.' },
  { en: 'Proprietary platform', es: 'Plataforma propia' },
  { en: 'Digital infrastructure developed by CTG One to manage production-batch participation in CTG Craft Beer, with operational traceability, tracking, and a participant dashboard.', es: 'Infraestructura digital desarrollada por CTG One para administrar inversión por lotes de producción de CTG Craft Beer, con trazabilidad operativa, seguimiento y panel del participante.' },
  { en: 'Open platform', es: 'Abrir plataforma' },

  { en: 'Our Portfolio', es: 'Nuestro portafolio' },
  { en: 'Our', es: 'Nuestros' },
  { en: 'businesses', es: 'negocios' },

  { en: 'Loyalty & Referrals', es: 'Lealtad y referidos' },
  { en: 'Earn by Engaging', es: 'Gana al participar' },
  { en: 'Earn by Referring', es: 'Gana al referir' },
  { en: 'Redeem Across the Ecosystem', es: 'Redime en todo el ecosistema' },
  { en: 'Tiered Recognition', es: 'Reconocimiento por niveles' },
  { en: 'The Token Powering', es: 'El token que impulsa' },
  { en: 'Our Ecosystem', es: 'Nuestro ecosistema' },
  { en: 'Total Supply', es: 'Suministro total' },
  { en: 'Token Holders', es: 'Titulares del token' },
  { en: 'Cross-unit payments and transactions', es: 'Pagos y transacciones entre unidades' },
  { en: 'Exclusive discounts and benefits', es: 'Descuentos y beneficios exclusivos' },
  { en: 'Loyalty rewards program', es: 'Programa de recompensas por lealtad' },

  { en: 'Get in Touch', es: 'Contáctanos' },
  { en: 'Technology for', es: 'Tecnología para' },
  { en: 'Real Operations', es: 'Operaciones reales' },
  { en: 'See how CTG One builds and runs technology across our businesses, and where our AI work stands today.', es: 'Conoce cómo CTG One crea y opera tecnología en sus negocios, y en qué punto está nuestro trabajo de IA.' },
  { en: 'Software built for our own businesses.', es: 'Software creado para nuestras propias empresas.' },

  { en: 'CTG Craft Beer Investment', es: 'CTG Craft Beer Inversión' },
  { en: 'Participate', es: 'Participar' },
  { en: 'See available batches', es: 'Ver lotes disponibles' },
  { en: 'How it works', es: 'Cómo funciona' },
  { en: 'Participate in the real production of', es: 'Participa en la producción real de' },
  { en: 'Finance the productive equivalent of identified CTG Craft Beer batches, follow their production and commercialization closely, and review settlement with full transparency. Real beer, real production, real inventory.', es: 'Financia el equivalente productivo de lotes identificados de CTG Craft Beer, sigue su producción y comercialización de cerca, y consulta la liquidación con transparencia total. Cerveza real, producción real, inventario real.' },
  { en: 'Real portfolio', es: 'Portafolio real' },
  { en: 'The styles of', es: 'Los estilos de' },
  { en: 'German recipe', es: 'Receta alemana' },
  { en: 'Product in circulation', es: 'Producto en circulación' },
  { en: 'Brand, product and commercialization beyond the screen.', es: 'Marca, producto y comercialización fuera de la pantalla.' },
  { en: 'The process', es: 'El proceso' },
  { en: 'From your investment to the', es: 'De tu inversión a la' },
  { en: 'sale', es: 'venta' },
  { en: 'Follow every stage of the batch: participation, production, commercialization and settlement.', es: 'Sigue cada etapa del lote: participación, producción, comercialización y liquidación.' },
  { en: 'Explore opportunities', es: 'Explora oportunidades' },
  { en: 'Participate in a batch', es: 'Participa en un lote' },
  { en: 'Track production', es: 'Sigue la producción' },
  { en: 'Track sales', es: 'Sigue las ventas' },
  { en: 'Review settlement', es: 'Consulta la liquidación' },
  { en: 'Withdraw or reinvest', es: 'Retira o reinvierte' },
  { en: 'Opportunities', es: 'Oportunidades' },
  { en: 'Production batches', es: 'Lotes de producción' },
  { en: 'Open simulator', es: 'Abrir simulador' },

  { en: 'Dashboard', es: 'Panel' },
  { en: 'Account Information', es: 'Información de Cuenta' },
  { en: 'Identity Verification (KYC):', es: 'Verificación de identidad (KYC):' },
  { en: 'Member since:', es: 'Miembro desde:' },
  { en: 'Balance', es: 'Saldo' },
  { en: 'Add funds', es: 'Recargar cuenta' },
  { en: 'Connect Wallet', es: 'Conectar Wallet' },
  { en: 'Transaction History', es: 'Historial de Transacciones' },
  { en: 'Products and Services', es: 'Productos y Servicios' },
  { en: 'My dashboard', es: 'Mi panel' },
  { en: 'Active capital', es: 'Capital activo' },
  { en: 'Available balance', es: 'Saldo disponible' },
  { en: 'Active allocations', es: 'Asignaciones activas' },
  { en: 'Request withdrawal', es: 'Solicitar retiro' },
  { en: 'Recent withdrawals', es: 'Retiros recientes' },
  { en: 'My allocations', es: 'Mis asignaciones' },

  { en: 'Full name', es: 'Nombre completo' },
  { en: 'Phone', es: 'Teléfono' },
  { en: 'Email', es: 'Correo electrónico' },
  { en: 'Password', es: 'Contraseña' },
  { en: 'Join the CTG One ecosystem.', es: 'Únete al ecosistema CTG One.' },
  { en: 'Already have an account?', es: '¿Ya tienes cuenta?' },
];

const enToEs = new Map(PHRASES.map(({ en, es }) => [en, es]));
const esToEn = new Map(PHRASES.map(({ en, es }) => [es, en]));
const englishValues = new Set(PHRASES.map(({ en }) => en));
const spanishValues = new Set(PHRASES.map(({ es }) => es));

export function translatePhrase(value: string, locale: Locale): string {
  const trimmed = value.trim();
  if (!trimmed) return value;

  // If the text is already in the requested language, do nothing. This makes
  // the translation layer idempotent and safe under React re-renders.
  if (locale === 'es' && spanishValues.has(trimmed)) return value;
  if (locale === 'en' && englishValues.has(trimmed)) return value;

  const translated = locale === 'es' ? enToEs.get(trimmed) : esToEn.get(trimmed);
  if (!translated || translated === trimmed) return value;
  const start = value.indexOf(trimmed);
  return `${value.slice(0, start)}${translated}${value.slice(start + trimmed.length)}`;
}
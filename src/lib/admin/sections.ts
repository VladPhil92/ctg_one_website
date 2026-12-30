import { IDENTITY_REVIEW_ROLES } from '@/lib/auth/identity-review-access';

/**
 * Mapa único de secciones del panel /admin.
 *
 * Lo comparten la barra de navegación (AdminNav) y el Command Center (/admin),
 * así ninguna sección queda sin acceso visible. Este mapa SOLO decide qué se
 * muestra: cada página y cada API siguen validando la autorización en servidor.
 */
export type InvestmentRole =
  | 'SUPER_ADMIN'
  | 'FINANCE_ADMIN'
  | 'PRODUCTION_MANAGER'
  | 'INVENTORY_MANAGER'
  | 'SALES_MANAGER'
  | 'AUDITOR'
  | 'PARTICIPANT'
  | null;

type Role = Exclude<InvestmentRole, null>;

export type AdminSection = {
  href: string;
  label: string;
  /** Sin `roles`: visible para cualquier administrador (igual que antes). */
  roles?: Role[];
};

export type AdminGroup = {
  id: string;
  label: string;
  summary: string;
  items: AdminSection[];
};

const OPS_READ: Role[] = ['SUPER_ADMIN','FINANCE_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER','SALES_MANAGER','AUDITOR'];

/** Descripción corta de cada sección, por ruta. */
export const SECTION_DESCRIPTIONS: Record<string, string> = {
  '/admin/usuarios': 'Consulta usuarios y roles globales.',
  '/admin/usuarios/sin-documento': 'Cuentas que aún no cargan su documento.',
  '/admin/kyc': 'Verificaciones de identidad pendientes de revisión.',
  '/admin/kyc/provider': 'Resultados informativos del proveedor de verificación (requiere MFA).',
  '/admin/kyc/recovery': 'Recuperación de identidad y alertas operativas de KYC (requiere MFA).',
  '/admin/roles': 'Privilegios globales y alcance de cada operador.',
  '/admin/depositos': 'Recargas operativas por validar.',
  '/admin/finance/crypto-topups': 'Seguimiento de recargas con criptoactivos.',
  '/admin/finance/topup-single-operator': 'Recarga por QR con un solo operador.',
  '/admin/finance/withdrawal-policy': 'Límites, plazos y destinos verificados de los retiros.',
  '/admin/finance/wallet-withdrawals': 'Cola de retiros del Saldo CTG: revisar, pagar y conciliar.',
  '/admin/finance/crypto-address-pool': 'Pool de direcciones para depósitos cripto.',
  '/admin/finance/wallet-health': 'Alertas y estados de envíos en Polygon (requiere MFA).',
  '/admin/finance/rails': 'Rails de pago configurados.',
  '/admin/finance/reinvestment': 'Rail de reinversión.',
  '/admin/finance/reconciliation': 'Contrasta proveedores y registros internos.',
  '/admin/inversion/solicitudes': 'Solicitudes nuevas o en revisión.',
  '/admin/inversion/mutuos': 'Comprobantes, cuotas e interruptor de habilitación.',
  '/inversion/admin': 'Resumen de lotes, participantes y retiros; crea lotes y avanza su estado.',
  '/inversion/admin/orders': 'Pagos de inversión por verificar antes de allocation y ledger.',
  '/admin/finance/private-financing': 'Gestión de financiamiento privado.',
  '/admin/aprobaciones': 'Doble aprobación de operaciones sensibles.',
  '/admin/transparencia': 'Actualizaciones, comentarios e impacto.',
  '/admin/acciones': 'Participación en utilidades: inventario, destinos de pago y comprobantes.',
  '/admin/operations': 'Crea lotes, avanza producción y registra ventas.',
  '/admin/operations/overview': 'Vista analítica de operaciones.',
  '/admin/operations/journey': 'Recorrido de punta a punta de un lote.',
  '/admin/operations/inventory': 'Existencias y movimientos.',
  '/admin/operations/scanner': 'Escaneo de botellas.',
  '/admin/operations/returns': 'Gestión de devoluciones.',
  '/admin/operations/labels': 'Etiquetas y códigos QR.',
  '/admin/operations/settlement': 'Liquidación de ventas.',
  '/admin/referidos': 'Crédito de aceleración por referidos.',
  '/admin/creditos': 'Solicitudes de estudio de Crédito Vantage (libranza).',
  '/admin/misiones': 'Misiones y recompensas de la comunidad.',
  '/admin/rewards': 'Laboratorio de rewards y fuentes.',
  '/admin/rewards/shadow': 'Motor en modo sombra.',
  '/admin/rewards/connectors': 'Conectores de fuentes de rewards.',
  '/admin/worldmakers': 'Dominio administrativo de World Makers.',
  '/admin/pqr': 'Peticiones, quejas y reclamos.',
  '/admin/system-health': 'Salud de servicios e integraciones.',
  '/admin/security/mfa': 'Autenticación reforzada para operaciones sensibles.',
  '/admin/analytics': 'Métricas ejecutivas agregadas.',
  '/admin/release-readiness': 'Evidencia y controles antes de promover Investment.',
  '/admin/knowledge': 'Corpus autorizado de CTG Knowledge.',
};

export function describe(href: string): string {
  return SECTION_DESCRIPTIONS[href] ?? '';
}

export const ADMIN_GROUPS: AdminGroup[] = [
  {
    id: 'personas',
    label: 'Personas e identidad',
    summary: 'Cuentas, verificación de identidad y permisos.',
    items: [
      { href: '/admin/usuarios', label: 'Usuarios', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
      { href: '/admin/usuarios/sin-documento', label: 'Sin documento', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
      { href: '/admin/kyc', label: 'KYC', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
      { href: '/admin/kyc/provider', label: 'KYC: proveedor', roles: [...IDENTITY_REVIEW_ROLES] },
      { href: '/admin/kyc/recovery', label: 'KYC: recuperación y alertas', roles: [...IDENTITY_REVIEW_ROLES] },
      { href: '/admin/roles', label: 'Roles', roles: ['SUPER_ADMIN'] },
    ],
  },
  {
    id: 'finanzas',
    label: 'Finanzas y wallet',
    summary: 'Depósitos, recargas, rails de pago y conciliación.',
    items: [
      { href: '/admin/depositos', label: 'Depósitos', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
      { href: '/admin/finance/crypto-topups', label: 'Recargas cripto', roles: ['SUPER_ADMIN'] },
      { href: '/admin/finance/topup-single-operator', label: 'Operador único QR', roles: ['SUPER_ADMIN'] },
      { href: '/admin/finance/withdrawal-policy', label: 'Política de retiros', roles: ['SUPER_ADMIN'] },
      { href: '/admin/finance/wallet-withdrawals', label: 'Retiros del wallet', roles: ['SUPER_ADMIN', 'FINANCE_ADMIN'] },
      { href: '/admin/finance/crypto-address-pool', label: 'Crypto Address Pool', roles: ['SUPER_ADMIN'] },
      { href: '/admin/finance/wallet-health', label: 'Estado de Wallet', roles: ['SUPER_ADMIN'] },
      { href: '/admin/finance/rails', label: 'Payment Rails', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
      { href: '/admin/finance/reinvestment', label: 'Reinvestment Rail', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
      { href: '/admin/finance/reconciliation', label: 'Provider Reconciliation', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
    ],
  },
  {
    id: 'inversion',
    label: 'Inversión',
    summary: 'Solicitudes, mutuos, órdenes y transparencia de proyectos.',
    items: [
      { href: '/admin/inversion/solicitudes', label: 'Solicitudes de inversión', roles: ['SUPER_ADMIN'] },
      { href: '/admin/inversion/mutuos', label: 'Mutuos PISÁO', roles: ['SUPER_ADMIN'] },
      { href: '/inversion/admin', label: 'Panel de lotes y retiros', roles: ['SUPER_ADMIN'] },
      { href: '/inversion/admin/orders', label: 'Verificación Bancolombia', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
      { href: '/admin/finance/private-financing', label: 'Financiamiento privado', roles: ['SUPER_ADMIN'] },
      { href: '/admin/aprobaciones', label: 'Aprobaciones', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
      { href: '/admin/acciones', label: 'Participación en utilidades', roles: ['SUPER_ADMIN'] },
      { href: '/admin/transparencia', label: 'Transparencia de proyectos', roles: ['SUPER_ADMIN'] },
      { href: '/admin/release-readiness', label: 'Release Readiness' },
    ],
  },
  {
    id: 'produccion',
    label: 'Producción y trazabilidad',
    summary: 'Lotes, inventario, botellas, ventas y liquidación.',
    items: [
      { href: '/admin/operations', label: 'Producción OS', roles: ['SUPER_ADMIN','PRODUCTION_MANAGER'] },
      { href: '/admin/operations/overview', label: 'Ops Intelligence', roles: OPS_READ },
      { href: '/admin/operations/journey', label: 'Golden Journey', roles: OPS_READ },
      { href: '/admin/operations/inventory', label: 'Inventario', roles: OPS_READ },
      { href: '/admin/operations/scanner', label: 'Scanner', roles: ['SUPER_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER','SALES_MANAGER'] },
      { href: '/admin/operations/returns', label: 'Devoluciones', roles: ['SUPER_ADMIN','SALES_MANAGER'] },
      { href: '/admin/operations/labels', label: 'QR & Labels', roles: ['SUPER_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER'] },
      { href: '/admin/operations/settlement', label: 'Settlement', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
    ],
  },
  {
    id: 'crecimiento',
    label: 'Crecimiento y comunidad',
    summary: 'Rewards, referidos, misiones, World Makers, conocimiento y PQR.',
    items: [
      { href: '/admin/referidos', label: 'Referidos (Accelerate)', roles: ['SUPER_ADMIN'] },
      { href: '/admin/creditos', label: 'Créditos Vantage', roles: ['SUPER_ADMIN'] },
      { href: '/admin/misiones', label: 'Misiones', roles: ['SUPER_ADMIN'] },
      { href: '/admin/rewards', label: 'Rewards Lab', roles: ['SUPER_ADMIN'] },
      { href: '/admin/rewards/shadow', label: 'Rewards Shadow', roles: ['SUPER_ADMIN'] },
      { href: '/admin/rewards/connectors', label: 'Rewards Sources', roles: ['SUPER_ADMIN'] },
      { href: '/admin/worldmakers', label: 'World Makers', roles: ['SUPER_ADMIN'] },
      { href: '/admin/knowledge', label: 'Knowledge' },
      { href: '/admin/pqr', label: 'PQR (quejas)', roles: ['SUPER_ADMIN'] },
    ],
  },
  {
    id: 'sistema',
    label: 'Seguridad y sistema',
    summary: 'Salud de servicios, MFA y analítica.',
    items: [
      { href: '/admin/system-health', label: 'System Health', roles: ['SUPER_ADMIN'] },
      { href: '/admin/security/mfa', label: 'MFA Seguridad', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
      { href: '/admin/analytics', label: 'Analytics', roles: ['SUPER_ADMIN'] },
    ],
  },
];

export function canSee(item: AdminSection, role: InvestmentRole): boolean {
  return !item.roles || (role !== null && item.roles.includes(role));
}

/** Grupos con solo las secciones visibles para el rol; omite grupos vacíos. */
export function visibleGroups(role: InvestmentRole): AdminGroup[] {
  return ADMIN_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => canSee(i, role)) })).filter((g) => g.items.length > 0);
}

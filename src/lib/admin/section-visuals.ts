import {
  Activity, BadgeCheck, Banknote, BarChart3, BookOpen, Boxes, Cable, CircleDollarSign, ClipboardCheck, Coins, Eye, Factory, FileSearch, Fingerprint, FlaskConical, Gift, Globe2, HandCoins, HeartPulse, Inbox, KeyRound, Landmark, Layers, MessageSquareWarning, Network, Percent, QrCode, Receipt, Repeat, Rocket, Scale, ScanLine, ShieldCheck, Tags, Target, TrendingUp, Undo2, UserCog, UserX, Users, Wallet, Waypoints, Workflow,
  type LucideIcon,
} from 'lucide-react';

/** Identidad visual de cada área del panel /admin: un color y un ícono propios. */
export type AreaVisual = { color: string; icon: LucideIcon; short: string };

export const AREA_VISUALS: Record<string, AreaVisual> = {
  personas: { color: '#6EA8FE', icon: Users, short: 'Personas' },
  finanzas: { color: '#3DDC97', icon: Wallet, short: 'Finanzas' },
  inversion: { color: '#E0B84F', icon: TrendingUp, short: 'Inversión' },
  produccion: { color: '#FF9F43', icon: Factory, short: 'Producción' },
  crecimiento: { color: '#FF7A8A', icon: Rocket, short: 'Crecimiento' },
  sistema: { color: '#B197FC', icon: ShieldCheck, short: 'Sistema' },
};

export const DEFAULT_AREA: AreaVisual = { color: '#C9A962', icon: Layers, short: 'Panel' };

const ITEM_ICONS: Record<string, LucideIcon> = {
  '/admin/usuarios': Users,
  '/admin/usuarios/sin-documento': UserX,
  '/admin/kyc': Fingerprint,
  '/admin/kyc/provider': ScanLine,
  '/admin/kyc/recovery': KeyRound,
  '/admin/roles': UserCog,
  '/admin/depositos': Banknote,
  '/admin/finance/crypto-topups': Coins,
  '/admin/finance/topup-single-operator': QrCode,
  '/admin/finance/withdrawal-policy': Banknote,
  '/admin/finance/wallet-withdrawals': Banknote,
  '/admin/finance/crypto-address-pool': Network,
  '/admin/finance/wallet-health': HeartPulse,
  '/admin/finance/rails': Cable,
  '/admin/finance/reinvestment': Repeat,
  '/admin/finance/reconciliation': Scale,
  '/admin/inversion/solicitudes': Inbox,
  '/admin/inversion/mutuos': HandCoins,
  '/inversion/admin': Layers,
  '/inversion/admin/orders': Landmark,
  '/admin/finance/private-financing': Percent,
  '/admin/aprobaciones': ClipboardCheck,
  '/admin/acciones': CircleDollarSign,
  '/admin/transparencia': Eye,
  '/admin/release-readiness': BadgeCheck,
  '/admin/operations': Factory,
  '/admin/operations/overview': BarChart3,
  '/admin/operations/journey': Waypoints,
  '/admin/operations/inventory': Boxes,
  '/admin/operations/scanner': ScanLine,
  '/admin/operations/returns': Undo2,
  '/admin/operations/labels': Tags,
  '/admin/operations/settlement': Receipt,
  '/admin/referidos': Gift,
  '/admin/creditos': Landmark,
  '/admin/misiones': Target,
  '/admin/rewards': FlaskConical,
  '/admin/rewards/shadow': Layers,
  '/admin/rewards/connectors': Workflow,
  '/admin/worldmakers': Globe2,
  '/admin/knowledge': BookOpen,
  '/admin/pqr': MessageSquareWarning,
  '/admin/system-health': Activity,
  '/admin/security/mfa': KeyRound,
  '/admin/analytics': BarChart3,
};

export function areaVisual(groupId: string | undefined): AreaVisual {
  return (groupId && AREA_VISUALS[groupId]) || DEFAULT_AREA;
}

export function itemIcon(href: string): LucideIcon {
  return ITEM_ICONS[href] ?? FileSearch;
}

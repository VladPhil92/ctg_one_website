'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

type InvestmentRole = 'SUPER_ADMIN' | 'FINANCE_ADMIN' | 'PRODUCTION_MANAGER' | 'INVENTORY_MANAGER' | 'SALES_MANAGER' | 'AUDITOR' | 'PARTICIPANT' | null;
type Item = { href: string; label: string; roles?: Exclude<InvestmentRole, null>[] };

const ITEMS: Item[] = [
  { href: '/admin', label: 'Command Center' },
  { href: '/admin/system-health', label: 'System Health', roles: ['SUPER_ADMIN'] },
  { href: '/admin/analytics', label: 'Analytics', roles: ['SUPER_ADMIN'] },
  { href: '/admin/rewards', label: 'Rewards Lab', roles: ['SUPER_ADMIN'] },
  { href: '/admin/rewards/shadow', label: 'Rewards Shadow', roles: ['SUPER_ADMIN'] },
  { href: '/admin/rewards/connectors', label: 'Rewards Sources', roles: ['SUPER_ADMIN'] },
  { href: '/admin/worldmakers', label: 'World Makers', roles: ['SUPER_ADMIN'] },
  { href: '/admin/operations', label: 'Producción OS', roles: ['SUPER_ADMIN','PRODUCTION_MANAGER'] },
  { href: '/admin/operations/overview', label: 'Ops Intelligence', roles: ['SUPER_ADMIN','FINANCE_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER','SALES_MANAGER','AUDITOR'] },
  { href: '/admin/operations/journey', label: 'Golden Journey', roles: ['SUPER_ADMIN','FINANCE_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER','SALES_MANAGER','AUDITOR'] },
  { href: '/admin/operations/inventory', label: 'Inventario', roles: ['SUPER_ADMIN','FINANCE_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER','SALES_MANAGER','AUDITOR'] },
  { href: '/admin/operations/scanner', label: 'Scanner', roles: ['SUPER_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER','SALES_MANAGER'] },
  { href: '/admin/operations/returns', label: 'Devoluciones', roles: ['SUPER_ADMIN','SALES_MANAGER'] },
  { href: '/admin/operations/labels', label: 'QR & Labels', roles: ['SUPER_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER'] },
  { href: '/admin/operations/settlement', label: 'Settlement', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
  { href: '/inversion/admin/orders', label: 'Verificación Bancolombia', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
  { href: '/admin/finance/private-financing', label: 'Financiamiento privado', roles: ['SUPER_ADMIN'] },
  { href: '/admin/inversion/solicitudes', label: 'Solicitudes de inversión', roles: ['SUPER_ADMIN'] },
  { href: '/admin/inversion/mutuos', label: 'Mutuos PISÁO', roles: ['SUPER_ADMIN'] },
  { href: '/admin/finance/rails', label: 'Payment Rails', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
  { href: '/admin/finance/crypto-address-pool', label: 'Crypto Address Pool', roles: ['SUPER_ADMIN'] },
  { href: '/admin/finance/topup-single-operator', label: 'Operador único QR', roles: ['SUPER_ADMIN'] },
  { href: '/admin/finance/crypto-topups', label: 'Recargas cripto', roles: ['SUPER_ADMIN'] },
  { href: '/admin/finance/reinvestment', label: 'Reinvestment Rail', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
  { href: '/admin/finance/reconciliation', label: 'Provider Reconciliation', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
  { href: '/admin/security/mfa', label: 'MFA Seguridad', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
  { href: '/admin/pqr', label: 'PQR (quejas)', roles: ['SUPER_ADMIN'] },
  { href: '/admin/aprobaciones', label: 'Aprobaciones', roles: ['SUPER_ADMIN','FINANCE_ADMIN'] },
  { href: '/admin/roles', label: 'Roles', roles: ['SUPER_ADMIN'] },
  { href: '/admin/usuarios', label: 'Usuarios', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
  { href: '/admin/usuarios/sin-documento', label: 'Sin documento', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
  { href: '/admin/kyc', label: 'KYC', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
  { href: '/admin/depositos', label: 'Depósitos', roles: ['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] },
  { href: '/admin/knowledge', label: 'Knowledge' },
];

export const AdminNav: React.FC<{ investmentRole: InvestmentRole }> = ({ investmentRole }) => {
  const pathname = usePathname();
  const { signOut, isSigningOut } = useAuth();
  const visibleItems = ITEMS.filter(item => !item.roles || (investmentRole && item.roles.includes(investmentRole)));
  const active = visibleItems.slice().sort((a,b)=>b.href.length-a.href.length).find(i=>pathname===i.href||pathname.startsWith(i.href+'/'));
  const isSuperAdmin = investmentRole === 'SUPER_ADMIN';

  return (
    <nav className="fixed inset-x-0 top-0 z-50 border-b border-white/[.07] bg-black/85 backdrop-blur-2xl">
      <div className="mx-auto flex h-[72px] max-w-[1540px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/admin" className="group flex shrink-0 items-center gap-3 pr-2">
          <div className="relative h-12 w-12 shrink-0 sm:h-14 sm:w-14">
            <Image src="/images/logo/ctg-one-coin-icon.png" alt="Mariamulata de CTG One" fill
              sizes="(min-width: 640px) 56px, 48px" priority className="object-contain" />
          </div>
          <div className="hidden lg:block min-w-[140px]">
            <span className="block text-[12px] font-outfit font-medium tracking-tight text-white">{isSuperAdmin ? 'CTG One Superadmin OS' : 'CTG One Admin OS'}</span>
            <span className="mt-1 flex items-center gap-1.5 text-[7px] uppercase tracking-[.18em] text-accent"><span className="h-1 w-1 rounded-full bg-accent shadow-[0_0_8px_rgba(201,169,98,.8)]" />{investmentRole ?? 'GLOBAL ADMIN'}</span>
          </div>
        </Link>

        <div className="hidden min-w-0 flex-1 xl:block">
          <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-white/[.055] bg-white/[.018] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {visibleItems.map(item => {
              const isActive = active?.href === item.href;
              return <Link key={item.href} href={item.href} className={`relative whitespace-nowrap rounded-lg px-3 py-2 text-[8px] font-medium uppercase tracking-[.12em] transition-all duration-200 ${isActive?'text-white':'text-text-dim hover:bg-white/[.035] hover:text-white'}`} style={isActive?{background:'linear-gradient(180deg,rgba(201,169,98,.13),rgba(201,169,98,.055))',boxShadow:'inset 0 0 0 1px rgba(201,169,98,.18)'}:undefined}>{item.label}{isActive&&<span className="absolute inset-x-3 -bottom-1 h-px bg-accent/70"/>}</Link>;
            })}
          </div>
        </div>

        <select className="min-w-0 flex-1 rounded-xl border border-white/[.08] bg-white/[.035] px-3 py-2 text-[9px] uppercase tracking-[.1em] text-white outline-none xl:hidden" value={active?.href ?? '/admin'} onChange={e=>{window.location.href=e.target.value}}>{visibleItems.map(i=><option key={i.href} value={i.href}>{i.label}</option>)}</select>

        <div className="ml-auto flex shrink-0 items-center border-l border-white/[.07] pl-3 sm:pl-4">
          <Link href="/dashboard" prefetch={false} aria-label="Cambiar a mi dashboard de usuario"
            className="mr-1 inline-flex min-h-11 shrink-0 items-center rounded-lg border border-accent/25 bg-accent/[.06] px-2.5 text-[10px] font-semibold text-accent transition hover:bg-accent/[.12] sm:px-3">
            <span className="hidden sm:inline">Dashboard de usuario</span><span className="sm:hidden">Mi cuenta</span>
          </Link>
          <button type="button" disabled={isSigningOut} onClick={() => void signOut()} className="rounded-lg px-2.5 py-2 text-[8px] uppercase tracking-[.13em] text-text-dim transition-colors hover:bg-white/[.04] hover:text-white">{isSigningOut ? 'Cerrando…' : 'Cerrar sesión'}</button>
        </div>
      </div>
    </nav>
  );
};

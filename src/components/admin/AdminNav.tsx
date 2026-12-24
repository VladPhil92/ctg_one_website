'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, LayoutDashboard } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { describe, visibleGroups, type InvestmentRole } from '@/lib/admin/sections';
import { areaVisual, itemIcon } from '@/lib/admin/section-visuals';
import styles from './AdminVisual.module.css';

export const AdminNav: React.FC<{ investmentRole: InvestmentRole }> = ({ investmentRole }) => {
  const pathname = usePathname();
  const { signOut, isSigningOut } = useAuth();
  const groups = React.useMemo(() => visibleGroups(investmentRole), [investmentRole]);
  const allItems = groups.flatMap(g => g.items.map(i => ({ ...i, groupId: g.id })));
  const active = allItems.slice().sort((a,b)=>b.href.length-a.href.length).find(i=>pathname===i.href||pathname.startsWith(i.href+'/'));
  const isSuperAdmin = investmentRole === 'SUPER_ADMIN';
  const [openId, setOpenId] = React.useState<string | null>(null);
  const barRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => { setOpenId(null); }, [pathname]);
  React.useEffect(() => {
    if (!openId) return;
    const onDown = (e: MouseEvent) => { if (barRef.current && !barRef.current.contains(e.target as Node)) setOpenId(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenId(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [openId]);

  return (
    <nav className="fixed inset-x-0 top-0 z-50 border-b border-white/[.07] bg-black/85 backdrop-blur-2xl">
      <div className="mx-auto flex h-[72px] max-w-[1540px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/admin" className="group flex shrink-0 items-center gap-3 pr-2">
          <div className="relative h-12 w-12 shrink-0 sm:h-14 sm:w-14">
            <Image src="/images/logo/ctg-one-coin-icon.png" alt="Mariamulata de CTG One" fill
              sizes="(min-width: 640px) 56px, 48px" priority className="object-contain" />
          </div>
          <div className="hidden min-w-[140px] 2xl:block">
            <span className="block text-[12px] font-outfit font-medium tracking-tight text-white">{isSuperAdmin ? 'CTG One Superadmin OS' : 'CTG One Admin OS'}</span>
            <span className="mt-1 flex items-center gap-1.5 text-[7px] uppercase tracking-[.18em] text-accent"><span className="h-1 w-1 rounded-full bg-accent shadow-[0_0_8px_rgba(201,169,98,.8)]" />{investmentRole ?? 'GLOBAL ADMIN'}</span>
          </div>
        </Link>

        <div ref={barRef} className="hidden min-w-0 flex-1 items-center gap-0.5 xl:flex">
          <Link href="/admin" aria-current={pathname === '/admin' ? 'page' : undefined} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-[10px] font-medium uppercase tracking-[.08em] transition-colors ${pathname === '/admin' ? 'bg-accent/[.14] text-white shadow-[inset_0_-2px_0_#C9A962]' : 'text-text-dim hover:bg-white/[.035] hover:text-white'}`}><LayoutDashboard size={14} aria-hidden="true" className="text-accent" />Inicio</Link>
          {groups.map(g => {
            const isOpen = openId === g.id;
            const isActive = active?.groupId === g.id;
            const v = areaVisual(g.id);
            const AreaIcon = v.icon;
            return (
              <div key={g.id} className="relative" style={{ '--area': v.color } as React.CSSProperties}>
                <button type="button" aria-expanded={isOpen} aria-haspopup="true" onClick={() => setOpenId(isOpen ? null : g.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-[10px] font-medium uppercase tracking-[.08em] transition-colors ${isActive ? `${styles.navBtnActive} text-white` : 'text-text-dim hover:bg-white/[.035] hover:text-white'}`}>
                  <span className={styles.navDot}><AreaIcon size={14} aria-hidden="true" /></span>
                  <span className="2xl:hidden">{v.short}</span><span className="hidden 2xl:inline">{g.label}</span><ChevronDown size={12} aria-hidden="true" className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen ? (
                  <div role="menu" className="absolute left-0 top-full z-50 mt-2 w-72 rounded-2xl border border-white/[.09] bg-[#0b0b0b]/95 p-2 shadow-[0_24px_60px_rgba(0,0,0,.5)] backdrop-blur-2xl">
                    {g.items.map(item => {
                      const ItemIcon = itemIcon(item.href);
                      return (
                      <Link key={item.href} role="menuitem" href={item.href} className={`flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[.05] ${active?.href === item.href ? 'bg-white/[.06]' : ''}`}>
                        <span className={`${styles.iconTile} mt-0.5 h-8 w-8 rounded-lg`}><ItemIcon size={15} aria-hidden="true" /></span>
                        <span className="min-w-0">
                          <span className="block text-xs font-medium text-white">{item.label}</span>
                          <span className="mt-0.5 block text-[10px] leading-4 text-text-dim">{describe(item.href)}</span>
                        </span>
                      </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <select aria-label="Ir a una sección del panel" className="min-w-0 flex-1 rounded-xl border border-white/[.08] bg-white/[.035] px-3 py-2 text-[11px] text-white outline-none xl:hidden" value={active?.href ?? '/admin'} onChange={e=>{window.location.href=e.target.value}}>
          <option value="/admin">Inicio · Command Center</option>
          {groups.map(g => <optgroup key={g.id} label={g.label}>{g.items.map(i=><option key={i.href} value={i.href}>{i.label}</option>)}</optgroup>)}
        </select>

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

'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { visibleGroups, type InvestmentRole } from '@/lib/admin/sections';
import { areaVisual, itemIcon } from '@/lib/admin/section-visuals';
import styles from './AdminVisual.module.css';

/** Banda de ubicación en las subpáginas: área (con su color e ícono) y sección actual. No aparece en /admin. */
export const AdminAreaBand: React.FC<{ investmentRole: InvestmentRole }> = ({ investmentRole }) => {
  const pathname = usePathname();
  const groups = React.useMemo(() => visibleGroups(investmentRole), [investmentRole]);
  if (pathname === '/admin') return null;
  const found = groups
    .flatMap((g) => g.items.map((i) => ({ ...i, group: g })))
    .sort((a, b) => b.href.length - a.href.length)
    .find((i) => pathname === i.href || pathname.startsWith(i.href + '/'));
  if (!found) return null;
  const v = areaVisual(found.group.id);
  const AreaIcon = v.icon;
  const ItemIcon = itemIcon(found.href);
  return (
    <div className={styles.band} style={{ '--area': v.color } as React.CSSProperties} aria-label="Ubicación en el panel">
      <span className={`${styles.iconTile} ${styles.bandIcon}`}><AreaIcon size={16} aria-hidden="true" /></span>
      <Link href={`/admin#area-${found.group.id}`} className="font-semibold text-white hover:underline">{found.group.label}</Link>
      <ChevronRight size={14} aria-hidden="true" className="text-text-dim" />
      <span className="inline-flex items-center gap-1.5" style={{ color: v.color }}><ItemIcon size={14} aria-hidden="true" />{found.label}</span>
      <Link href="/admin" className="ml-auto text-[11px] text-text-muted hover:text-white">← Command Center</Link>
    </div>
  );
};

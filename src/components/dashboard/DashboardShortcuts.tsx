'use client';

import Link from 'next/link';
import { ArrowRight, BarChart3, BookOpen, Gift, ShieldCheck, WalletCards } from 'lucide-react';
import { DashboardServiceMaturity } from './DashboardServiceMaturity';
import type { DashboardShortcut } from '@/lib/account/dashboard-shortcuts';

const areas = { identity: 'identity', wallet: 'money', investment: 'invest', education: 'learn', rewards: 'rewards' } as const;
const icons = { identity: ShieldCheck, wallet: WalletCards, investment: BarChart3, education: BookOpen, rewards: Gift };

export function DashboardShortcuts({ shortcuts }: { shortcuts: DashboardShortcut[] }) {
  return <section aria-labelledby="account-shortcuts-title">
    <h2 id="account-shortcuts-title" className="font-outfit text-2xl font-semibold">Accesos de tu cuenta</h2>
    <p className="mt-1 text-sm text-white/65">Ordenados según el estado disponible de tus servicios.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {shortcuts.map(item => {
        const Icon = icons[item.key];
        return <Link data-dash-card data-dash-surface data-dash-interactive data-area={areas[item.key]} key={item.key} href={item.href} prefetch={false}
          className="group flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#101315] p-5 hover:border-[#e3b653]/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e3b653]">
          <div className="flex flex-wrap items-center justify-between gap-2"><span data-dash-icon className="grid h-12 w-12 place-items-center rounded-xl"><Icon size={22} aria-hidden="true" /></span>{(item.key === 'wallet' || item.key === 'rewards') && <DashboardServiceMaturity service={item.key} />}</div>
          <h3 className="mt-3 font-outfit text-lg font-semibold">{item.title}</h3>
          <p className="mt-1 flex-1 break-words text-sm leading-6 text-white/70">{item.detail}</p>
          <span className="mt-3 inline-flex items-center gap-2 text-sm font-semibold" data-dash-cta>{item.action} <ArrowRight size={16} aria-hidden="true" className="transition-transform duration-300 group-hover:translate-x-1.5" /></span>
        </Link>;
      })}
    </div>
  </section>;
}

'use client';

import Link from 'next/link';
import { ArrowRight, Bell, RefreshCw } from 'lucide-react';
import type { DashboardAttention } from '@/lib/account/dashboard-attention';

export function DashboardAttentionPanel({ items, loading, onRefresh }: {
  items: DashboardAttention[];
  loading: boolean;
  onRefresh: () => void;
}) {
  return <section data-dash-surface aria-labelledby="dashboard-attention-title" className="rounded-2xl border border-white/10 bg-[#101315] p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="dashboard-attention-title" className="flex items-center gap-2 font-outfit text-xl font-semibold">
        <Bell size={20} className="text-[#e3b653]" aria-hidden="true" /> Avisos de tu cuenta
      </h2>
      <button type="button" onClick={onRefresh} disabled={loading}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653] disabled:opacity-50">
        <RefreshCw size={16} aria-hidden="true" /> Actualizar
      </button>
    </div>
    {loading ? <p role="status" className="mt-3 text-sm text-white/65">Consultando avisos…</p>
      : items.length === 0 ? <p className="mt-3 text-sm text-white/65">No hay avisos pendientes en los servicios consultados.</p>
      : <ul className="mt-3 divide-y divide-white/10">{items.map(item =>
        <li key={item.key}><Link href={item.href} className="flex min-h-14 items-center gap-3 py-3">
          <span className={`h-2 w-2 shrink-0 rounded-full ${item.priority === 'action' ? 'bg-[#e3b653]' : 'bg-sky-400'}`} aria-hidden="true" />
          <span className="min-w-0 flex-1"><strong className="block text-sm">{item.title}</strong>
            <span className="mt-1 block text-sm text-white/65">{item.detail}</span></span>
          <ArrowRight size={16} className="shrink-0 text-[#e3b653]" aria-hidden="true" />
        </Link></li>)}</ul>}
  </section>;
}

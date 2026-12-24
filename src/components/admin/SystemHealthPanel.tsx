'use client';

import { AdminPageHeader, StatusChip, TONE_COLOR, type Tone } from '@/components/admin/AdminPageUi';
import React, { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock3, RefreshCw, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { HealthCheck, SystemHealthSnapshot } from '@/lib/observability/health';

const statusMeta = {
  healthy: { label: 'Healthy', icon: CheckCircle2, className: 'text-emerald-300 border-emerald-500/20 bg-emerald-500/[.06]' },
  degraded: { label: 'Degraded', icon: AlertTriangle, className: 'text-amber-300 border-amber-500/20 bg-amber-500/[.06]' },
  unhealthy: { label: 'Unhealthy', icon: ShieldAlert, className: 'text-red-300 border-red-500/20 bg-red-500/[.06]' },
  pending_schema: { label: 'Pending schema', icon: Clock3, className: 'text-sky-300 border-sky-500/20 bg-sky-500/[.06]' },
} as const;

const TONE_BY_STATUS: Record<keyof typeof statusMeta, Tone> = { healthy: 'success', degraded: 'pending', unhealthy: 'danger', pending_schema: 'review' };

function CheckCard({ check }: { check: HealthCheck }) {
  const meta = statusMeta[check.status];
  return (
    <article className="rounded-2xl border border-white/10 bg-white/[.02] p-5" style={{ borderLeft: `3px solid ${TONE_COLOR[TONE_BY_STATUS[check.status]]}` }}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-white">{check.label}</p>
          <p className="mt-2 text-xs leading-relaxed text-text-muted">{check.detail}</p>
        </div>
        <StatusChip tone={TONE_BY_STATUS[check.status]}>{meta.label}</StatusChip>
      </div>
      {typeof check.latencyMs === 'number' && (
        <p className="mt-4 text-[10px] text-text-dim">Latency · {check.latencyMs} ms</p>
      )}
    </article>
  );
}

export function SystemHealthPanel() {
  const [snapshot, setSnapshot] = useState<SystemHealthSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/system-health', { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? 'Health check failed');
      setSnapshot(payload as SystemHealthSnapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Health check failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <div className="space-y-6">
      <AdminPageHeader href="/admin/system-health" title="System Health" description="Diagnóstico read-only del runtime, Supabase, esquema de inversión y migraciones operativas. Los componentes aún no instalados se reportan como pendientes sin degradar el resto de CTG One." stats={snapshot ? [{ label: 'Sanos', value: snapshot.summary.healthy, tone: 'success' }, { label: 'Degradados', value: snapshot.summary.degraded, tone: snapshot.summary.degraded > 0 ? 'pending' : 'neutral' }, { label: 'Con falla', value: snapshot.summary.unhealthy, tone: snapshot.summary.unhealthy > 0 ? 'danger' : 'neutral' }] : undefined} actions={<Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> {loading ? 'Checking' : 'Refresh'}
          </Button>} />

      {error && <div className="rounded-xl border border-red-500/30 bg-red-500/[.06] text-red-300 px-4 py-3 text-sm">{error}</div>}

      {snapshot && (
        <>
          <section className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-2xl border p-5 lg:col-span-1" style={{ borderColor: `${TONE_COLOR[snapshot.status === 'healthy' ? 'success' : snapshot.status === 'degraded' ? 'pending' : 'danger']}55`, background: `linear-gradient(160deg, ${TONE_COLOR[snapshot.status === 'healthy' ? 'success' : snapshot.status === 'degraded' ? 'pending' : 'danger']}14, rgba(255,255,255,.01) 70%)` }}>
              <Activity size={18} className="text-accent mb-4" />
              <p className="text-[9px] uppercase tracking-[.15em] text-text-dim">Overall</p>
              <p className="text-xl font-outfit font-semibold mt-1 capitalize">{snapshot.status}</p>
            </div>
            {[
              ['Healthy', snapshot.summary.healthy, 'success'],
              ['Degraded', snapshot.summary.degraded, 'pending'],
              ['Unhealthy', snapshot.summary.unhealthy, 'danger'],
              ['Pending schema', snapshot.summary.pendingSchema, 'review'],
            ].map(([label, value, tone]) => (
              <div key={String(label)} className="rounded-2xl border p-5" style={{ borderColor: `${TONE_COLOR[tone as Tone]}40`, background: `linear-gradient(160deg, ${TONE_COLOR[tone as Tone]}10, rgba(255,255,255,.01) 70%)` }}>
                <p className="text-[9px] uppercase tracking-[.15em] text-text-dim">{label}</p>
                <p className="text-3xl font-outfit font-semibold mt-2">{value}</p>
              </div>
            ))}
          </section>

          <section className="grid lg:grid-cols-2 gap-4">
            {snapshot.checks.map(check => <CheckCard key={check.id} check={check} />)}
          </section>

          <p className="text-[10px] text-text-dim">Last checked · {new Date(snapshot.checkedAt).toLocaleString()}</p>
        </>
      )}
    </div>
  );
}

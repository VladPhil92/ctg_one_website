'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Container } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import styles from '@/components/dashboard/AreaPage.module.css';

type Offering = {
  id: string;
  slug: string;
  title: string;
  offering_type: string;
};

type QueueItem = {
  id: string;
  user_id: string;
  status: string;
  currency: string;
  total_amount: number;
  payment_provider: string | null;
  created_at: string;
  items: Array<{
    offeringId: string;
    quantity: number;
    unitAmount: number;
    offering: Offering | null;
  }>;
};

type Settlement = {
  id: string;
  order_id: string;
  payment_provider: string;
  provider_reference: string;
  total_amount: number;
  currency: string;
  operator_user_id: string;
  operator_note: string | null;
  settled_at: string;
};

type OperationsResponse = {
  ok?: boolean;
  error?: string;
  queue?: QueueItem[];
  recentSettlements?: Settlement[];
};

type Draft = { reference: string; note: string };

function formatAmount(amount: number, currency: string) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function shortId(value: string) {
  return value.slice(0, 8).toUpperCase();
}

export default function EducationSettlementOperationsPage() {
  const { isAuthenticated, isLoading, profile } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<OperationsResponse>({});
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error' | 'forbidden'>('idle');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/iniciar-sesion?next=/dashboard/educacion/operaciones');
    }
  }, [isAuthenticated, isLoading, router]);

  const load = useCallback(async () => {
    if (!isAuthenticated || profile?.role !== 'admin') return;
    setState('loading');
    try {
      const response = await fetch('/api/education/operations/settlements', { cache: 'no-store' });
      const payload = (await response.json().catch(() => ({}))) as OperationsResponse;
      if (response.status === 403) {
        setState('forbidden');
        return;
      }
      if (!response.ok || !payload.ok) {
        setState('error');
        return;
      }
      setData(payload);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [isAuthenticated, profile?.role]);

  useEffect(() => {
    if (profile?.role === 'admin') void load();
  }, [load, profile?.role]);

  function updateDraft(orderId: string, field: keyof Draft, value: string) {
    setDrafts((current) => ({
      ...current,
      [orderId]: {
        reference: current[orderId]?.reference ?? '',
        note: current[orderId]?.note ?? '',
        [field]: value,
      },
    }));
  }

  async function settle(order: QueueItem) {
    const draft = drafts[order.id] ?? { reference: '', note: '' };
    const reference = draft.reference.trim();
    if (!reference || settlingId) return;

    setSettlingId(order.id);
    setNotice(null);
    try {
      const response = await fetch('/api/education/operations/settlements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          providerReference: reference,
          note: draft.note.trim(),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; replayed?: boolean };
      if (!response.ok || !payload.ok) {
        setNotice(`No se pudo confirmar la orden ${shortId(order.id)}. ${payload.error ?? 'Verifica la referencia e intenta de nuevo.'}`);
        return;
      }

      setNotice(payload.replayed
        ? `La orden ${shortId(order.id)} ya estaba conciliada con esa referencia.`
        : `Pago confirmado. La orden ${shortId(order.id)} quedó pagada y el acceso fue concedido.`);
      setDrafts((current) => {
        const next = { ...current };
        delete next[order.id];
        return next;
      });
      await load();
    } catch {
      setNotice('No fue posible completar la operación. No se modificó el acceso desde el navegador.');
    } finally {
      setSettlingId(null);
    }
  }

  if (isLoading || (!profile && isAuthenticated)) {
    return <div className="min-h-screen bg-[#030303]" />;
  }

  if (!isAuthenticated) return <div className="min-h-screen bg-[#030303]" />;

  if (profile?.role !== 'admin' || state === 'forbidden') {
    return (
      <div className="min-h-screen bg-[#050505] text-white">
        <Navbar />
        <main data-area="learn" className={`${styles.page} pb-20 pt-24`}>
          <Container>
            <section className="rounded-3xl border border-white/10 bg-white/[.025] p-8">
              <ShieldCheck className="h-6 w-6 text-accent" aria-hidden="true" />
              <h1 className="mt-5 font-outfit text-3xl font-semibold">Operaciones restringidas</h1>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-white/50">Esta consola sólo está disponible para el rol administrativo canónico de CTG One.</p>
              <Link href="/dashboard/educacion" className="mt-6 inline-flex min-h-11 items-center gap-2 text-[10px] font-bold uppercase tracking-[.14em] text-accent"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Volver a Educación</Link>
            </section>
          </Container>
        </main>
      </div>
    );
  }

  const queue = data.queue ?? [];
  const history = data.recentSettlements ?? [];

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <Navbar />
      <main data-area="learn" className={`${styles.page} pb-20 pt-24`}>
        <Container>
          <section className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/[.055] to-white/[.015] p-6 sm:p-8">
            <Link href="/dashboard/educacion" className="inline-flex min-h-11 items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-accent"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Biblioteca educativa</Link>
            <div className="mt-5 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[.24em] text-white/55">CTG One / Education Settlement Operations</p>
                <h1 className="mt-3 font-outfit text-4xl font-semibold tracking-[-.045em] sm:text-5xl">Conciliación de pagos educativos</h1>
                <p className="mt-4 max-w-3xl text-sm leading-7 text-white/55">Revisa órdenes pendientes y confirma únicamente pagos que ya hayan sido verificados externamente. El importe y la moneda no son editables aquí: provienen de la orden canónica.</p>
              </div>
              <button type="button" onClick={() => void load()} disabled={state === 'loading'} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 px-4 text-[10px] font-bold uppercase tracking-[.13em] text-white/60 disabled:opacity-50"><RefreshCw className={state === 'loading' ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden="true" /> Actualizar</button>
            </div>
          </section>

          <section className="mt-5 grid gap-3 sm:grid-cols-3">
            <Metric icon={<Clock3 className="h-4 w-4" />} label="Pendientes" value={String(queue.length)} />
            <Metric icon={<CheckCircle2 className="h-4 w-4" />} label="Conciliaciones recientes" value={String(history.length)} />
            <Metric icon={<ShieldCheck className="h-4 w-4" />} label="Control" value="Admin" />
          </section>

          {notice ? <p role="status" className="mt-5 rounded-2xl border border-accent/20 bg-accent/10 p-4 text-sm leading-6 text-white/75">{notice}</p> : null}
          {state === 'error' ? <p role="alert" className="mt-5 rounded-2xl border border-red-400/20 bg-red-500/5 p-4 text-sm text-red-200">No fue posible sincronizar la cola de conciliación. No se modificó ninguna orden.</p> : null}

          <section className="mt-8">
            <div className="mb-4">
              <p className="text-[9px] font-semibold uppercase tracking-[.24em] text-white/55">Cola operativa</p>
              <h2 className="mt-2 font-outfit text-2xl font-semibold">Órdenes manual-assisted pendientes</h2>
            </div>

            <div className="space-y-4">
              {state === 'loading' ? <p className="text-sm text-white/55">Sincronizando órdenes…</p> : null}
              {state === 'ready' && queue.length === 0 ? <div className="rounded-2xl border border-white/10 bg-white/[.025] p-6 text-sm leading-7 text-white/55">No hay órdenes pendientes de conciliación.</div> : null}
              {queue.map((order) => {
                const draft = drafts[order.id] ?? { reference: '', note: '' };
                return (
                  <article key={order.id} className="rounded-2xl border border-white/10 bg-white/[.025] p-5 sm:p-6">
                    <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <p className="font-mono text-[10px] uppercase tracking-[.12em] text-white/55">Orden {shortId(order.id)}</p>
                            <p className="mt-2 break-all font-mono text-[10px] text-white/55">{order.id}</p>
                          </div>
                          <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.12em] text-amber-200">{order.status}</span>
                        </div>
                        <p className="mt-5 font-outfit text-3xl font-semibold">{formatAmount(order.total_amount, order.currency)}</p>
                        <p className="mt-2 text-xs text-white/55">Creada {new Date(order.created_at).toLocaleString('es-CO')} · {order.payment_provider ?? 'sin proveedor'}</p>
                        <div className="mt-5 space-y-2 border-t border-white/[.07] pt-4">
                          {order.items.map((item, index) => <div key={`${order.id}-${item.offeringId}-${index}`} className="flex items-start justify-between gap-4 text-sm"><span className="text-white/65">{item.offering?.title ?? item.offeringId}</span><span className="shrink-0 text-white/55">{item.quantity} × {formatAmount(item.unitAmount, order.currency)}</span></div>)}
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/[.07] bg-black/20 p-4 sm:p-5">
                        <label className="block text-[9px] font-bold uppercase tracking-[.16em] text-white/55" htmlFor={`reference-${order.id}`}>Referencia externa verificada</label>
                        <input id={`reference-${order.id}`} value={draft.reference} onChange={(event) => updateDraft(order.id, 'reference', event.target.value)} maxLength={240} autoComplete="off" className="mt-2 min-h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-accent/50" placeholder="Ej. comprobante o referencia bancaria" />
                        <label className="mt-4 block text-[9px] font-bold uppercase tracking-[.16em] text-white/55" htmlFor={`note-${order.id}`}>Nota operativa opcional</label>
                        <textarea id={`note-${order.id}`} value={draft.note} onChange={(event) => updateDraft(order.id, 'note', event.target.value)} maxLength={2000} rows={3} className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none focus:border-accent/50" placeholder="Evidencia o contexto de la verificación" />
                        <p className="mt-3 text-[11px] leading-5 text-white/55">Al confirmar, PostgreSQL vuelve a validar rol, estado, proveedor y suma de ítems. Después marca la orden como pagada y concede el entitlement en una sola transacción.</p>
                        <button type="button" onClick={() => void settle(order)} disabled={!draft.reference.trim() || settlingId !== null} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[10px] font-bold uppercase tracking-[.13em] text-black disabled:cursor-not-allowed disabled:opacity-40"><ShieldCheck className="h-4 w-4" aria-hidden="true" /> {settlingId === order.id ? 'Conciliando…' : 'Confirmar pago y conceder acceso'}</button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="mt-10">
            <div className="mb-4">
              <p className="text-[9px] font-semibold uppercase tracking-[.24em] text-white/55">Auditoría</p>
              <h2 className="mt-2 font-outfit text-2xl font-semibold">Conciliaciones recientes</h2>
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              {history.length === 0 ? <div className="rounded-2xl border border-white/10 bg-white/[.025] p-6 text-sm text-white/55">Todavía no existen conciliaciones educativas.</div> : null}
              {history.map((settlement) => <article key={settlement.id} className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><div className="flex items-start justify-between gap-4"><div className="flex items-start gap-3"><ReceiptText className="mt-0.5 h-4 w-4 text-accent" aria-hidden="true" /><div><p className="font-mono text-[10px] text-white/55">Orden {shortId(settlement.order_id)}</p><p className="mt-2 text-sm font-semibold text-white/80">{formatAmount(settlement.total_amount, settlement.currency)}</p></div></div><span className="text-[9px] font-bold uppercase tracking-[.12em] text-emerald-300">Verificada</span></div><p className="mt-4 break-all text-xs text-white/55">Ref. {settlement.provider_reference}</p><p className="mt-2 text-[10px] text-white/55">{new Date(settlement.settled_at).toLocaleString('es-CO')}</p>{settlement.operator_note ? <p className="mt-3 text-xs leading-5 text-white/55">{settlement.operator_note}</p> : null}</article>)}
            </div>
          </section>
        </Container>
      </main>
    </div>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><div className="flex items-center justify-between text-accent">{icon}<span className="font-mono text-lg font-semibold text-white">{value}</span></div><p className="mt-3 text-[9px] font-semibold uppercase tracking-[.16em] text-white/55">{label}</p></div>;
}
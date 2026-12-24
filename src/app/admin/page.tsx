import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowUpRight,
  Database,
  Factory,
  Fingerprint,
  Inbox,
  HandCoins,
  Landmark,
  Banknote,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import { StatCard } from '@/components/admin/StatCard';
import { InvestmentFunnelPanel } from '@/components/admin/InvestmentFunnelPanel';
import { formatCents } from '@/lib/format';
import { describe, visibleGroups } from '@/lib/admin/sections';
import { areaVisual, itemIcon, AREA_VISUALS } from '@/lib/admin/section-visuals';
import styles from '@/components/admin/AdminVisual.module.css';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';

type AdminCommandSnapshot = {
  generated_at: string;
  total_users: number;
  pending_kyc: number;
  pending_deposits: number;
  operational_wallet_balance_cents: number;
  total_lots: number;
  pending_investment_orders: number;
  funding_open_lots: number;
};

type InvestmentRole =
  | 'SUPER_ADMIN'
  | 'FINANCE_ADMIN'
  | 'PRODUCTION_MANAGER'
  | 'INVENTORY_MANAGER'
  | 'SALES_MANAGER'
  | 'AUDITOR'
  | 'PARTICIPANT'
  | null;

export default async function AdminOverviewPage() {
  if (!isSupabaseConfigured) redirect('/');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/iniciar-sesion');

  const [{ data, error }, { data: investmentProfile }] = await Promise.all([
    supabase.rpc('get_admin_command_snapshot'),
    supabase
      .from('investment_participant_profiles')
      .select('investment_role')
      .eq('user_id', user.id)
      .maybeSingle(),
  ]);

  if (error) throw new Error(`No se pudo cargar el snapshot administrativo: ${error.message}`);

  const snapshot = data as AdminCommandSnapshot;
  const investmentRole = (investmentProfile?.investment_role ?? null) as InvestmentRole;
  const isSuperAdmin = investmentRole === 'SUPER_ADMIN';

  const totalUsers = Number(snapshot?.total_users ?? 0);
  const pendingKyc = Number(snapshot?.pending_kyc ?? 0);
  const pendingDeposits = Number(snapshot?.pending_deposits ?? 0);
  const totalFundsCents = Number(snapshot?.operational_wallet_balance_cents ?? 0);
  const lots = Number(snapshot?.total_lots ?? 0);
  const pendingOrders = Number(snapshot?.pending_investment_orders ?? 0);
  const openLots = Number(snapshot?.funding_open_lots ?? 0);
  // Mutuos PISÁO: comprobantes por validar. Tabla solo de servidor; el conteo se lee aquí tras comprobar SUPER_ADMIN.
  let pendingMutuos = 0;
  let pendingInterests = 0;
  if (isSuperAdmin && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const { count } = await createAdminClient().from('pisao_loans').select('id', { count: 'exact', head: true }).eq('status', 'PAYMENT_SUBMITTED');
      pendingMutuos = count ?? 0;
      const interests = await createAdminClient().from('investment_interest_requests').select('id', { count: 'exact', head: true }).in('status', ['SUBMITTED', 'IN_REVIEW']);
      pendingInterests = interests.count ?? 0;
    } catch { pendingMutuos = 0; }
  }
  const attentionCount = pendingKyc + pendingDeposits + pendingOrders + pendingMutuos + pendingInterests;
  const groups = visibleGroups(investmentRole);
  const badges: Record<string, number> = {
    '/admin/kyc': pendingKyc,
    '/admin/depositos': pendingDeposits,
    '/inversion/admin/orders': pendingOrders,
    '/admin/inversion/solicitudes': pendingInterests,
    '/admin/inversion/mutuos': pendingMutuos,
  };
  const generatedAt = snapshot?.generated_at
    ? new Date(snapshot.generated_at).toLocaleString('es-CO', {
        timeZone: 'America/Bogota',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Ahora';

  return (
    <div className="space-y-8 lg:space-y-10">
      <section
        className="relative overflow-hidden rounded-[30px] border border-white/[.085] px-6 py-7 sm:px-8 sm:py-9 lg:px-10"
        style={{
          background: 'linear-gradient(135deg,rgba(20,20,20,.975),rgba(8,8,8,.94))',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,.025),0 30px 80px rgba(0,0,0,.24)',
        }}
      >
        <div className="absolute -right-24 -top-32 h-80 w-80 rounded-full border border-accent/[.08]" />
        <div className="absolute -right-12 -top-20 h-56 w-56 rounded-full border border-accent/[.06]" />
        <div className="absolute bottom-0 right-0 h-44 w-[55%] bg-[radial-gradient(circle_at_70%_100%,rgba(201,169,98,.09),transparent_58%)]" />

        <div className="relative grid gap-7 xl:grid-cols-[1fr_auto] xl:items-end">
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_12px_rgba(201,169,98,.8)]" />
              <p className="text-[8px] uppercase tracking-[.28em] text-accent">
                CTG One · {isSuperAdmin ? 'Superadmin Command Center' : 'Administrative Command Layer'}
              </p>
              <span className="rounded-full border border-accent/20 bg-accent/[.05] px-2.5 py-1 text-[7px] font-semibold uppercase tracking-[.18em] text-accent">
                {investmentRole ?? 'GLOBAL ADMIN'}
              </span>
            </div>

            <h1 className="max-w-4xl text-4xl font-outfit font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl">
              {isSuperAdmin ? (
                <>
                  Superadmin <span className="text-accent">Command Center</span>
                </>
              ) : (
                <>
                  Admin <span className="text-accent">OS</span>
                </>
              )}
            </h1>

            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-text-muted">
              {isSuperAdmin
                ? 'Vista ejecutiva del ecosistema CTG One. Desde aquí puedes priorizar excepciones, entrar a controles críticos y supervisar identidad, finanzas, inversión, producción, seguridad y gobierno de acceso sin mezclar este entorno con el dashboard de usuario.'
                : 'Control central de identidad, operaciones, inversión, producción, trazabilidad y conocimiento. Cada dominio conserva su propia autorización y fuente de verdad.'}
            </p>
            <div className="mt-6">
              <Link href="/dashboard" prefetch={false}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-accent/40 bg-accent px-5 py-3 text-sm font-semibold text-black transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                Ver mi experiencia de usuario <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
              <p className="mt-2 text-xs text-text-muted">Accede con tu misma cuenta y regresa al panel administrativo cuando lo desees.</p>
            </div>
          </div>

          <div className="grid min-w-[250px] grid-cols-2 gap-2 sm:min-w-[320px]">
            <HeroMetric label="Atención requerida" value={String(attentionCount)} alert={attentionCount > 0} />
            <HeroMetric label="Usuarios" value={String(totalUsers)} />
            <HeroMetric label="Lotes abiertos" value={String(openLots)} />
            <HeroMetric label="Snapshot" value={generatedAt} compact />
          </div>
        </div>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[8px] uppercase tracking-[.22em] text-text-dim">LIVE OVERVIEW</p>
            <h2 className="mt-2 text-xl font-outfit font-semibold text-white">Estado operativo</h2>
          </div>
          <p className="text-[10px] text-text-dim">Snapshot agregado desde Supabase · {generatedAt}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <StatCard label="Usuarios" value={String(totalUsers)} href="/admin/usuarios" icon={Users} color={AREA_VISUALS.personas.color} />
          <StatCard label="Fondos operativos" value={formatCents(totalFundsCents)} icon={Wallet} color={AREA_VISUALS.finanzas.color} />
          <StatCard label="Lotes registrados" value={String(lots)} href="/admin/operations" icon={Factory} color={AREA_VISUALS.produccion.color} />
          <StatCard
            label="Pagos inversión por verificar"
            value={String(pendingOrders)}
            href="/inversion/admin/orders"
            highlight={pendingOrders > 0}
            icon={Landmark}
            color={AREA_VISUALS.inversion.color}
          />
        </div>
      </section>

      <section>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[8px] uppercase tracking-[.22em] text-text-dim">PRIORITY QUEUE</p>
            <h2 className="mt-2 text-2xl font-outfit font-semibold tracking-tight text-white">Pendientes que requieren decisión</h2>
          </div>
          <span className="rounded-full border border-white/[.08] px-3 py-1.5 text-[8px] uppercase tracking-[.14em] text-text-dim">
            {attentionCount === 0 ? 'Sin pendientes críticos' : `${attentionCount} pendientes`}
          </span>
        </div>

        <div className={`grid gap-3 md:grid-cols-3 ${isSuperAdmin ? 'xl:grid-cols-5' : ''}`}>
          <QueueCard
            href="/admin/kyc"
            icon={Fingerprint}
            color={AREA_VISUALS.personas.color}
            label="Identity & KYC"
            value={pendingKyc}
            text="Verificaciones de identidad pendientes de revisión administrativa."
          />
          <QueueCard
            href="/admin/depositos"
            icon={Banknote}
            color={AREA_VISUALS.finanzas.color}
            label="Depósitos"
            value={pendingDeposits}
            text="Recargas operativas que todavía requieren validación."
          />
          <QueueCard
            href="/inversion/admin/orders"
            icon={Landmark}
            color={AREA_VISUALS.inversion.color}
            label="Órdenes de inversión"
            value={pendingOrders}
            text="Pagos de inversión pendientes de verificación antes de allocation y ledger."
          />
          {isSuperAdmin ? (
            <QueueCard
              href="/admin/inversion/solicitudes"
              icon={Inbox}
              color={AREA_VISUALS.inversion.color}
              label="Solicitudes de inversión"
              value={pendingInterests}
              text="Solicitudes nuevas o en revisión que esperan respuesta del equipo."
            />
          ) : null}
          {isSuperAdmin ? (
            <QueueCard
              href="/admin/inversion/mutuos"
              icon={HandCoins}
              color={AREA_VISUALS.inversion.color}
              label="Mutuos PISÁO"
              value={pendingMutuos}
              text="Contratos firmados con comprobante por validar, cuotas e interruptor de habilitación."
            />
          ) : null}
        </div>
      </section>

      {isSuperAdmin ? <InvestmentFunnelPanel /> : null}

      <section aria-labelledby="admin-sections-title">
        <div className="mb-5">
          <p className="text-[10px] uppercase tracking-[.2em] text-text-dim">NAVEGACIÓN</p>
          <h2 id="admin-sections-title" className="mt-2 text-2xl font-outfit font-semibold tracking-tight text-white">Todas las secciones</h2>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-text-muted">
            Agrupadas por área. Cada acceso conserva su propia autorización; solo ves las secciones que tu rol permite.
          </p>
          <nav aria-label="Áreas del panel" className="mt-4 flex flex-wrap gap-2">
            {groups.map((g) => {
              const v = areaVisual(g.id);
              const Icon = v.icon;
              return (
                <a key={g.id} href={`#area-${g.id}`} className={styles.chip} style={{ '--area': v.color } as React.CSSProperties}>
                  <span className={styles.chipIcon}><Icon size={14} aria-hidden="true" /></span>
                  {g.label}
                  <span className={styles.chipCount}>{g.items.length}</span>
                </a>
              );
            })}
          </nav>
        </div>

        <div className="space-y-6">
          {groups.map((g) => {
            const v = areaVisual(g.id);
            const Icon = v.icon;
            const areaBadges = g.items.reduce((n, i) => n + (badges[i.href] ?? 0), 0);
            return (
              <div key={g.id} id={`area-${g.id}`} className={`${styles.area} scroll-mt-28`} style={{ '--area': v.color } as React.CSSProperties}>
                <div className={styles.areaHead}>
                  <span className={`${styles.iconTile} ${styles.areaIcon}`}><Icon size={24} aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <h3 className="text-lg font-outfit font-semibold text-white">{g.label}</h3>
                    <p className="text-xs text-text-muted">{g.summary}</p>
                  </div>
                  <span className={styles.areaCount}>
                    {areaBadges > 0 ? `${areaBadges} por revisar · ` : ''}{g.items.length} secciones
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {g.items.map((item) => (
                    <SectionCard key={item.href} href={item.href} title={item.label} text={describe(item.href)} badge={badges[item.href]} icon={itemIcon(item.href)} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section
        className="flex flex-col gap-4 rounded-2xl border border-white/[.07] p-5 sm:flex-row sm:items-center sm:justify-between"
        style={{ background: 'linear-gradient(90deg,rgba(201,169,98,.035),rgba(255,255,255,.012))' }}
      >
        <div className="flex gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-accent/15 bg-accent/[.04]">
            <Database size={17} className="text-accent" />
          </div>
          <div>
            <p className="text-sm font-medium text-white">Supabase es la fuente de verdad.</p>
            <p className="mt-1.5 max-w-4xl text-xs leading-relaxed text-text-muted">
              Admin OS no reemplaza las restricciones de base de datos. Los cambios de alto riesgo pasan por RPCs autorizadas, RLS, state machines y audit logs; la interfaz solo orquesta esos controles.
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-white/[.07] px-3 py-1.5 text-[8px] uppercase tracking-[.14em] text-text-dim">
          Governed runtime
        </span>
      </section>
    </div>
  );
}

function HeroMetric({
  label,
  value,
  alert = false,
  compact = false,
}: {
  label: string;
  value: string;
  alert?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/[.07] bg-white/[.018] px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[7px] uppercase tracking-[.14em] text-text-dim">{label}</p>
        <span className={`h-1.5 w-1.5 rounded-full ${alert ? 'bg-accent shadow-[0_0_10px_rgba(201,169,98,.8)]' : 'bg-emerald-400/55'}`} />
      </div>
      <p className={`mt-2 font-outfit font-semibold text-white ${compact ? 'text-[11px]' : 'text-2xl'}`}>{value}</p>
    </div>
  );
}

function QueueCard({
  href,
  icon: Icon,
  color,
  label,
  value,
  text,
}: {
  href: string;
  icon: LucideIcon;
  color: string;
  label: string;
  value: number;
  text: string;
}) {
  const requiresAttention = value > 0;
  return (
    <Link
      href={href}
      className={`${styles.queue} ${requiresAttention ? styles.queueHot : ''}`}
      style={{ '--area': color } as React.CSSProperties}
    >
      <div className="flex items-start justify-between gap-4">
        <span className={`${styles.iconTile} ${styles.queueIcon}`}><Icon size={22} aria-hidden="true" /></span>
        <span className="font-outfit text-4xl font-semibold" style={{ color: requiresAttention ? color : '#fff' }}>{value}</span>
      </div>
      <h3 className="mt-5 text-sm font-semibold text-white">{label}</h3>
      <p className="mt-2 text-[11px] leading-5 text-text-muted">{text}</p>
      <div className="mt-4 flex items-center justify-between border-t border-white/[.06] pt-3">
        <span className="text-[10px] font-semibold uppercase tracking-[.14em]" style={{ color }}>{requiresAttention ? 'Revisar ahora' : 'Revisar'}</span>
        <ArrowUpRight size={14} aria-hidden="true" style={{ color }} />
      </div>
    </Link>
  );
}

function SectionCard({ href, title, text, badge, icon: Icon }: { href: string; title: string; text: string; badge?: number; icon: LucideIcon }) {
  const hasBadge = typeof badge === 'number' && badge > 0;
  return (
    <Link href={href} className={styles.item}>
      <div className="flex items-start justify-between gap-3">
        <span className={`${styles.iconTile} ${styles.itemIcon}`}><Icon size={18} aria-hidden="true" /></span>
        <div className="flex shrink-0 items-center gap-2">
          {hasBadge ? <span className={styles.badge} aria-label={`${badge} pendientes`}>{badge}</span> : null}
          <ArrowUpRight size={14} aria-hidden="true" className="text-text-dim" />
        </div>
      </div>
      <h4 className="text-sm font-semibold text-white">{title}</h4>
      <p className="text-[11px] leading-5 text-text-muted">{text}</p>
    </Link>
  );
}

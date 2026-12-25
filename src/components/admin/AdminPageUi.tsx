import React from 'react';
import { CheckCircle2, CircleDashed, Clock3, Info, XCircle, type LucideIcon } from 'lucide-react';
import { ADMIN_GROUPS } from '@/lib/admin/sections';
import { areaVisual, itemIcon } from '@/lib/admin/section-visuals';
import styles from './AdminVisual.module.css';

/** Color e ícono del área a la que pertenece una ruta del panel (solo presentación). */
export function areaForHref(href: string) {
  const group = ADMIN_GROUPS.find((g) => g.items.some((i) => i.href === href));
  return { group, visual: areaVisual(group?.id), Icon: itemIcon(href) };
}

export type Tone = 'pending' | 'review' | 'success' | 'danger' | 'info' | 'neutral';
export const TONE_COLOR: Record<Tone, string> = {
  pending: '#F5B946',
  review: '#6EA8FE',
  success: '#3DDC97',
  danger: '#FF6B6B',
  info: '#B197FC',
  neutral: '#9aa0a6',
};
const TONE_ICON: Record<Tone, LucideIcon> = { pending: Clock3, review: CircleDashed, success: CheckCircle2, danger: XCircle, info: Info, neutral: CircleDashed };

/** Chip de estado con color e ícono (nunca solo color: siempre lleva texto). */
export function StatusChip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  const Icon = TONE_ICON[tone];
  return (
    <span className={styles.chipStatus} style={{ '--tone': TONE_COLOR[tone] } as React.CSSProperties}>
      <Icon size={12} aria-hidden="true" />
      {children}
    </span>
  );
}

export type HeaderStat = { label: string; value: React.ReactNode; tone?: Tone };

export function AdminPageHeader({
  href, title, description, stats, actions, titleId,
}: { href: string; title: string; titleId?: string; description?: React.ReactNode; stats?: HeaderStat[]; actions?: React.ReactNode }) {
  const { group, visual, Icon } = areaForHref(href);
  return (
    <header className={styles.pageHeader} style={{ '--area': visual.color } as React.CSSProperties}>
      <div className="relative flex flex-wrap items-start gap-4">
        <span className={`${styles.iconTile} ${styles.pageHeaderIcon}`}><Icon size={26} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[.22em]" style={{ color: visual.color }}>{group?.label ?? 'Panel'}</p>
          <h1 id={titleId} className="mt-1 text-2xl font-outfit font-semibold text-white sm:text-4xl">{title}</h1>
          {description ? <div className="mt-2 max-w-3xl text-sm leading-relaxed text-text-muted">{description}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {stats?.length ? (
        <div className={`relative ${styles.stats}`}>
          {stats.map((s) => (
            <div key={s.label} className={styles.statPill} style={{ '--tone': TONE_COLOR[s.tone ?? 'neutral'] } as React.CSSProperties}>
              <strong>{s.value}</strong><span>{s.label}</span>
            </div>
          ))}
        </div>
      ) : null}
    </header>
  );
}

/** Estado vacío con ilustración del color del área. */
export function EmptyState({ href, title, text }: { href: string; title: string; text?: string }) {
  const { visual } = areaForHref(href);
  return (
    <div className={styles.empty} style={{ '--area': visual.color } as React.CSSProperties} role="status">
      <svg width="96" height="72" viewBox="0 0 96 72" fill="none" aria-hidden="true">
        <rect x="10" y="14" width="76" height="46" rx="10" fill={visual.color} fillOpacity=".08" stroke={visual.color} strokeOpacity=".45" />
        <path d="M10 38h22l6 8h20l6-8h22" stroke={visual.color} strokeOpacity=".55" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="72" cy="16" r="10" fill="#0a0a0a" stroke={visual.color} strokeOpacity=".7" />
        <path d="M67.5 16l3 3 6-6" stroke={visual.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="20" cy="8" r="2" fill={visual.color} fillOpacity=".5" />
        <circle cx="30" cy="4" r="1.5" fill={visual.color} fillOpacity=".35" />
      </svg>
      <p className="text-sm font-semibold text-white">{title}</p>
      {text ? <p className="max-w-md text-xs leading-relaxed text-text-muted">{text}</p> : null}
    </div>
  );
}

export function Avatar({ name, color }: { name: string | null | undefined; color: string }) {
  const initials = (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
  return <span className={styles.avatar} style={{ '--area': color } as React.CSSProperties} aria-hidden="true">{initials}</span>;
}

export function ErrorNotice({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/[.06] p-4 text-sm text-red-300">
      <XCircle size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

const cls = (...c: Array<string | false | undefined>) => c.filter(Boolean).join(' ');

/** Panel con título, ícono del área y contenido; envuelve bloques de una pantalla de decisión. */
export function AdminPanel({
  href, title, hint, aside, children, label, as: Tag = 'section',
}: { href: string; title: string; hint?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; label?: string; as?: 'section' | 'li' | 'div' }) {
  const { visual, Icon } = areaForHref(href);
  return (
    <Tag className={styles.panel} style={{ '--area': visual.color } as React.CSSProperties} aria-label={label}>
      <div className={styles.panelHead}>
        <span className={`${styles.iconTile} ${styles.panelIcon}`}><Icon size={18} aria-hidden="true" /></span>
        <div className="min-w-0"><h2 className={styles.panelTitle}>{title}</h2>{hint ? <p className={styles.panelHint}>{hint}</p> : null}</div>
        {aside ? <div className={styles.panelAside}>{aside}</div> : null}
      </div>
      {children}
    </Tag>
  );
}

/** Campo de formulario con etiqueta asociada, ayuda y estilo coherente. */
export function Field({ id, label, help, children }: { id: string; label: string; help?: string; children: (props: { id: string; className: string }) => React.ReactNode }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>{label}</label>
      {help ? <span className={styles.fieldHelp}>{help}</span> : null}
      {children({ id, className: styles.input })}
    </div>
  );
}

type BtnVariant = 'primary' | 'ghost' | 'danger' | 'warn' | 'neutral';
export function btnClass(variant: BtnVariant = 'ghost') {
  return cls(styles.btn, variant === 'primary' && styles.btnPrimary, variant === 'danger' && styles.btnDanger, variant === 'warn' && styles.btnWarn, variant === 'neutral' && styles.btnNeutral);
}
/** Estilos de botón para usar en <button> con handlers propios. */
export const btn = btnClass;

export type StepState = 'done' | 'current' | 'todo' | 'failed';
/** Pasos de estado (p. ej. Firmado → Comprobante → Validado → Activo). */
export function StatusSteps({ steps, href, label }: { steps: Array<{ label: string; state: StepState }>; href: string; label: string }) {
  const { visual } = areaForHref(href);
  return (
    <ol className={styles.steps} aria-label={label} style={{ '--area': visual.color } as React.CSSProperties}>
      {steps.map((s, i) => (
        <li key={s.label} className={cls(styles.step, s.state === 'done' && styles.stepDone, s.state === 'current' && styles.stepCurrent, s.state === 'failed' && styles.stepFailed)} aria-current={s.state === 'current' ? 'step' : undefined}>
          <span className={styles.stepDot} aria-hidden="true">{s.state === 'done' ? '✓' : s.state === 'failed' ? '×' : i + 1}</span>
          {s.label}
          <span className="sr-only">{s.state === 'done' ? ' (completado)' : s.state === 'current' ? ' (actual)' : s.state === 'failed' ? ' (no continuó)' : ''}</span>
        </li>
      ))}
    </ol>
  );
}

/** Tabla legible dentro de un contenedor con scroll horizontal en móvil. */
export function DataTable({ href, caption, compact, children }: { href: string; caption: string; compact?: boolean; children: React.ReactNode }) {
  const { visual } = areaForHref(href);
  return (
    <div className={styles.tableWrap} style={{ '--area': visual.color } as React.CSSProperties} tabIndex={0} role="region" aria-label={caption}>
      <table className={cls(styles.table, compact && styles.tableCompact)}><caption className="sr-only">{caption}</caption>{children}</table>
    </div>
  );
}

export function Notice({ tone = 'pending', children }: { tone?: Tone; children: React.ReactNode }) {
  return <div className={styles.notice} style={{ '--tone': TONE_COLOR[tone] } as React.CSSProperties}><Info size={16} aria-hidden="true" className="mt-0.5 shrink-0" /><div>{children}</div></div>;
}

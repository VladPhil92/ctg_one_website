/* Ilustraciones decorativas para estados vacíos (SVG propio, sin dependencias). */
import styles from './AreaVisual.module.css';

type Kind = 'wallet' | 'chain' | 'activity' | 'portfolio';

export function AreaIllustration({ kind }: { kind: Kind }) {
  const stroke = 'rgb(var(--area-rgb))';
  return (
    <svg viewBox="0 0 160 110" fill="none" aria-hidden="true" focusable="false">
      <ellipse cx="80" cy="98" rx="52" ry="7" fill="rgba(255,255,255,.06)" />
      {kind === 'wallet' && (
        <g className={styles.float}>
          <rect x="34" y="30" width="92" height="56" rx="12" fill="rgba(var(--area-rgb),.10)" stroke={stroke} strokeWidth="2" />
          <path d="M34 46h92" stroke={stroke} strokeOpacity=".5" strokeWidth="2" />
          <rect x="96" y="58" width="30" height="18" rx="9" fill="rgba(var(--area-rgb),.22)" stroke={stroke} strokeWidth="2" />
          <circle className={styles.pulse} cx="108" cy="67" r="3.5" fill={stroke} />
        </g>
      )}
      {kind === 'chain' && (
        <g className={styles.float}>
          <rect x="30" y="38" width="38" height="38" rx="9" fill="rgba(var(--area-rgb),.10)" stroke={stroke} strokeWidth="2" />
          <rect x="92" y="38" width="38" height="38" rx="9" fill="rgba(var(--area-rgb),.10)" stroke={stroke} strokeWidth="2" />
          <path d="M68 57h24" stroke={stroke} strokeWidth="2" strokeDasharray="4 4" />
          <circle className={styles.pulse} cx="80" cy="57" r="4" fill={stroke} />
        </g>
      )}
      {kind === 'activity' && (
        <g className={styles.float}>
          <path d="M26 82h108" stroke="rgba(255,255,255,.18)" strokeWidth="2" strokeLinecap="round" />
          {[0, 1, 2, 3, 4].map(i => (
            <rect key={i} x={36 + i * 20} y={70 - [14, 26, 18, 34, 22][i]} width="12" height={[14, 26, 18, 34, 22][i]} rx="4"
              fill="rgba(var(--area-rgb),.14)" stroke={stroke} strokeOpacity=".7" strokeWidth="1.5" strokeDasharray="3 3" />
          ))}
          <circle className={styles.pulse} cx="116" cy="30" r="5" fill={stroke} />
        </g>
      )}
      {kind === 'portfolio' && (
        <g className={styles.float}>
          <circle cx="80" cy="52" r="30" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="12" />
          <path d="M80 22a30 30 0 0 1 28 19" stroke={stroke} strokeWidth="12" strokeLinecap="round" fill="none" strokeDasharray="4 10" />
          <circle className={styles.pulse} cx="80" cy="52" r="6" fill={stroke} />
        </g>
      )}
    </svg>
  );
}

export function EmptyState({ kind, title, children }: { kind: Kind; title: string; children?: React.ReactNode }) {
  return (
    <div className={styles.empty}>
      <AreaIllustration kind={kind} />
      <p className="text-sm font-medium text-white/80">{title}</p>
      {children}
    </div>
  );
}

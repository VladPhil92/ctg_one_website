import React from 'react';
import { COLOMBIA_MAP_VIEWBOX, COLOMBIA_OFFICE_POINTS, COLOMBIA_OUTLINE_PATH } from '@/data/colombia-map';

const GOLD = '#D4A259';
const GOLD_SOFT = 'rgba(212,162,89,0.55)';
const LINE = 'rgba(255,255,255,0.14)';

const MAP_DOTS: Array<[number, number]> = Array.from({ length: 14 * 11 }, (_, n) => [(-60 + (n % 14) * 52), Math.floor(n / 14) * 68 - 10]);

/** Hero: isometric stack of platform layers connected to operating-business nodes. */
export const HeroPlatformIllustration: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 520 460" className={className} role="img" aria-label="CTG One platform layers" fill="none">
    <defs>
      <linearGradient id="ab-layer" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={GOLD} stopOpacity="0.28" />
        <stop offset="1" stopColor={GOLD} stopOpacity="0.04" />
      </linearGradient>
      <linearGradient id="ab-side" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={GOLD} stopOpacity="0.2" />
        <stop offset="1" stopColor={GOLD} stopOpacity="0.02" />
      </linearGradient>
      <radialGradient id="ab-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor={GOLD} stopOpacity="0.28" />
        <stop offset="1" stopColor={GOLD} stopOpacity="0" />
      </radialGradient>
    </defs>
    <ellipse cx="260" cy="250" rx="240" ry="170" fill="url(#ab-glow)" />
    {/* orbit rings */}
    <ellipse cx="260" cy="235" rx="230" ry="110" stroke={LINE} strokeDasharray="3 7" className="about-spin-slow" style={{ transformOrigin: '260px 235px' }} />
    <ellipse cx="260" cy="235" rx="170" ry="80" stroke="rgba(212,162,89,0.18)" />
    {[0, 1, 2, 3].map((i) => {
      const y = 330 - i * 62;
      return (
        <g key={i} className="about-float" style={{ animationDelay: `${i * 0.5}s` }}>
          <path d={`M260 ${y - 54} L400 ${y} L260 ${y + 54} L120 ${y} Z`} fill="url(#ab-layer)" stroke={GOLD_SOFT} strokeWidth={i === 3 ? 1.4 : 1} />
          <path d={`M120 ${y} L260 ${y + 54} L260 ${y + 70} L120 ${y + 16} Z`} fill="url(#ab-side)" stroke="rgba(212,162,89,0.25)" />
          <path d={`M400 ${y} L260 ${y + 54} L260 ${y + 70} L400 ${y + 16} Z`} fill="url(#ab-side)" stroke="rgba(212,162,89,0.18)" />
          {/* grid lines */}
          <path d={`M190 ${y - 27} L330 ${y + 27} M330 ${y - 27} L190 ${y + 27}`} stroke="rgba(255,255,255,0.07)" />
          <circle cx={260} cy={y} r={i === 3 ? 7 : 4} fill={GOLD} opacity={i === 3 ? 1 : 0.7} />
        </g>
      );
    })}
    {/* vertical data spine */}
    <path d="M260 90 V330" stroke={GOLD} strokeOpacity="0.5" strokeDasharray="2 6" />
    {/* satellite nodes */}
    {[
      [70, 120],
      [455, 150],
      [470, 330],
      [55, 320],
    ].map(([x, y], i) => (
      <g key={i}>
        <path d={`M${x} ${y} L260 235`} stroke="rgba(212,162,89,0.22)" strokeDasharray="4 6" />
        <circle cx={x} cy={y} r="17" fill="#0a0a0a" stroke={GOLD_SOFT} />
        <circle cx={x} cy={y} r="5" fill={GOLD} className="about-pulse" style={{ animationDelay: `${i * 0.6}s` }} />
      </g>
    ))}
    <circle cx="260" cy="82" r="22" fill="#0a0a0a" stroke={GOLD} />
    <path d="M251 82 l6 6 l12 -13" stroke={GOLD} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

type ArtKind = 'code' | 'ai' | 'workflow' | 'data' | 'network' | 'cloud';

/** Per-capability spot illustration (200x120). */
export const CapabilityArt: React.FC<{ kind: ArtKind; className?: string }> = ({ kind, className }) => {
  const g = { stroke: GOLD_SOFT, strokeWidth: 1.2, fill: 'none' } as const;
  const soft = { stroke: LINE, strokeWidth: 1, fill: 'none' } as const;
  let body: React.ReactNode;
  switch (kind) {
    case 'code':
      body = (
        <>
          <rect x="30" y="14" width="140" height="92" rx="10" {...g} />
          <path d="M30 34 H170" {...soft} />
          <circle cx="44" cy="24" r="2.5" fill={GOLD} /><circle cx="54" cy="24" r="2.5" fill={LINE} /><circle cx="64" cy="24" r="2.5" fill={LINE} />
          <path d="M60 58 L46 70 L60 82" {...g} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M140 58 L154 70 L140 82" {...g} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M92 86 L108 54" stroke={GOLD} strokeWidth="1.6" strokeLinecap="round" />
        </>
      );
      break;
    case 'ai':
      body = (
        <>
          {[[40, 30], [40, 60], [40, 90], [100, 20], [100, 50], [100, 80], [100, 105], [160, 45], [160, 75]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="5" fill={i > 6 ? GOLD : '#0a0a0a'} stroke={GOLD_SOFT} />
          ))}
          {[[40, 30], [40, 60], [40, 90]].flatMap(([x, y], i) =>
            [[100, 20], [100, 50], [100, 80], [100, 105]].map(([x2, y2], j) => (
              <path key={`${i}-${j}`} d={`M${x} ${y} L${x2} ${y2}`} stroke="rgba(212,162,89,0.16)" />
            )),
          )}
          {[[100, 20], [100, 50], [100, 80], [100, 105]].flatMap(([x, y], i) =>
            [[160, 45], [160, 75]].map(([x2, y2], j) => (
              <path key={`b${i}-${j}`} d={`M${x} ${y} L${x2} ${y2}`} stroke="rgba(212,162,89,0.3)" />
            )),
          )}
        </>
      );
      break;
    case 'workflow':
      body = (
        <>
          <rect x="16" y="46" width="44" height="28" rx="8" {...g} />
          <rect x="78" y="14" width="44" height="28" rx="8" {...g} />
          <rect x="78" y="78" width="44" height="28" rx="8" {...g} />
          <rect x="140" y="46" width="44" height="28" rx="8" stroke={GOLD} strokeWidth="1.4" fill="rgba(212,162,89,0.08)" />
          <path d="M60 60 C70 60 70 28 78 28 M60 60 C70 60 70 92 78 92 M122 28 C132 28 132 60 140 60 M122 92 C132 92 132 60 140 60" {...g} />
          <path d="M152 60 l6 6 l10 -12" stroke={GOLD} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      );
      break;
    case 'data':
      body = (
        <>
          <ellipse cx="100" cy="28" rx="52" ry="14" {...g} fill="rgba(212,162,89,0.07)" />
          <path d="M48 28 V58 C48 66 71 72 100 72 C129 72 152 66 152 58 V28" {...g} />
          <path d="M48 58 V88 C48 96 71 102 100 102 C129 102 152 96 152 88 V58" {...g} />
          <path d="M48 43 C48 51 71 57 100 57 C129 57 152 51 152 43" {...soft} />
          <circle cx="132" cy="88" r="3" fill={GOLD} />
        </>
      );
      break;
    case 'network':
      body = (
        <>
          <circle cx="100" cy="60" r="16" stroke={GOLD} strokeWidth="1.4" fill="rgba(212,162,89,0.08)" />
          {[[30, 24], [170, 24], [30, 98], [170, 98], [100, 8]].map(([x, y], i) => (
            <g key={i}>
              <path d={`M100 60 L${x} ${y}`} stroke="rgba(212,162,89,0.3)" strokeDasharray="3 4" />
              <circle cx={x} cy={y} r="8" fill="#0a0a0a" stroke={GOLD_SOFT} />
            </g>
          ))}
          <circle cx="100" cy="60" r="4" fill={GOLD} />
        </>
      );
      break;
    case 'cloud':
      body = (
        <>
          <path d="M58 82 C40 82 32 62 48 54 C48 36 74 28 86 44 C98 26 128 34 128 56 C148 54 158 82 138 82 Z" {...g} fill="rgba(212,162,89,0.07)" />
          <path d="M100 100 V84 M84 100 H116" {...soft} />
          <path d="M92 66 l8 8 l14 -16" stroke={GOLD} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <path d="M150 20 l14 6 v12 c0 8 -6 13 -14 16 c-8 -3 -14 -8 -14 -16 V26 Z" {...g} />
        </>
      );
      break;
  }
  return (
    <svg viewBox="0 0 200 120" className={className} aria-hidden="true" fill="none">
      {body}
    </svg>
  );
};

/** Operating model: six steps on a closed loop with a rotating dashed ring. */
export const OperatingLoop: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 400 400" className={className} aria-hidden="true" fill="none">
    <circle cx="200" cy="200" r="168" stroke="rgba(212,162,89,0.18)" />
    <circle cx="200" cy="200" r="168" stroke={GOLD} strokeOpacity="0.5" strokeDasharray="2 14" className="about-spin-slow" style={{ transformOrigin: '200px 200px' }} />
    <circle cx="200" cy="200" r="118" stroke={LINE} strokeDasharray="4 6" />
    <circle cx="200" cy="200" r="70" stroke="rgba(212,162,89,0.25)" />
    {Array.from({ length: 6 }).map((_, i) => {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const x = 200 + 168 * Math.cos(a);
      const y = 200 + 168 * Math.sin(a);
      return (
        <g key={i}>
          <path d={`M200 200 L${x} ${y}`} stroke="rgba(212,162,89,0.1)" />
          <circle cx={x} cy={y} r="6" fill={GOLD} className="about-pulse" style={{ animationDelay: `${i * 0.4}s` }} />
        </g>
      );
    })}
  </svg>
);

/**
 * Cartographic map of Colombia (real Natural Earth outline, Mercator) with the two offices
 * placed at their real coordinates: Cartagena (administrative HQ) and Floridablanca.
 */
export const OfficesLink: React.FC<{
  className?: string;
  count: number;
  ariaLabel: string;
  cities: [string, string];
}> = ({ className, count, ariaLabel, cities }) => {
  const { width, height } = COLOMBIA_MAP_VIEWBOX;
  const a = COLOMBIA_OFFICE_POINTS.cartagena;
  const b = COLOMBIA_OFFICE_POINTS.floridablanca;
  const pad = 70;
  const mx = (a.x + b.x) / 2 + 60;
  const my = Math.min(a.y, b.y) - 20;
  const arc = `M${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`;
  const points = [a, b].slice(0, Math.max(2, count));
  return (
    <svg
      viewBox={`${-pad} ${-20} ${width + pad * 2 + 120} ${height + 40}`}
      className={className}
      role="img"
      aria-label={ariaLabel}
      fill="none"
    >
      <defs>
        <linearGradient id="of-arc" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={GOLD} stopOpacity="0.95" />
          <stop offset="1" stopColor={GOLD} stopOpacity="0.5" />
        </linearGradient>
        <radialGradient id="of-land" cx="40%" cy="30%" r="80%">
          <stop offset="0" stopColor={GOLD} stopOpacity="0.2" />
          <stop offset="1" stopColor={GOLD} stopOpacity="0.04" />
        </radialGradient>
        <filter id="of-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      <path d={COLOMBIA_OUTLINE_PATH} stroke={GOLD} strokeOpacity="0.5" strokeWidth="6" filter="url(#of-glow)" />
      <path d={COLOMBIA_OUTLINE_PATH} fill="url(#of-land)" stroke={GOLD} strokeOpacity="0.85" strokeWidth="1.2" strokeLinejoin="round" />
      {MAP_DOTS.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="1.5" fill={GOLD} fillOpacity="0.4" />
      ))}
      <path d={arc} stroke="url(#of-arc)" strokeWidth="1.8" strokeDasharray="6 8" className="about-map-arc" />
      {points.map((p, i) => {
        const left = i === 0;
        return (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="26" fill="rgba(212,162,89,0.12)" className="about-pulse" style={{ animationDelay: `${i * 0.8}s` }} />
            <circle cx={p.x} cy={p.y} r="12" fill="#0a0a0a" stroke={GOLD} strokeWidth="1.5" />
            <circle cx={p.x} cy={p.y} r="4.5" fill={GOLD} />
            <text
              x={left ? p.x - 22 : p.x + 22}
              y={p.y + 5}
              textAnchor={left ? 'end' : 'start'}
              fill="#f5e6c8"
              fontSize="17"
              fontFamily="inherit"
              letterSpacing="0.5"
            >
              {cities[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/** Layered architecture diagram used beside the maturity cards. */
export type ArchitectureLayer = { label: string; status: string };

/**
 * Shared-architecture diagram: one isometric slab per layer, base at the bottom.
 * LIVE slabs are solid gold; any other status is dashed and dimmer. Slab numbers
 * match the cards beside it, and `activeIndex` links hover/focus both ways.
 */
export const ArchitectureStack: React.FC<{
  className?: string;
  layers: ArchitectureLayer[];
  activeIndex?: number | null;
  onActivate?: (index: number | null) => void;
  baseLabel: string;
  title: string;
}> = ({ className, layers, activeIndex = null, onActivate, baseLabel, title }) => {
  const step = 46;
  const baseY = 40 + (layers.length - 1) * step;
  const height = baseY + 78;
  return (
    <svg viewBox={`0 0 320 ${height}`} className={className} role="img" aria-label={title} fill="none">
      <line x1="160" y1="14" x2="160" y2={baseY} stroke="rgba(212,162,89,0.25)" strokeDasharray="2 5" />
      {layers.map((layer, i) => {
        const y = baseY - i * step;
        const live = layer.status === 'LIVE';
        const active = activeIndex === i;
        const stroke = live ? GOLD : 'rgba(255,255,255,0.38)';
        const sideStroke = live ? 'rgba(212,162,89,0.4)' : 'rgba(255,255,255,0.16)';
        return (
          <g
            key={layer.label}
            className="about-float"
            style={{ animationDelay: `${i * 0.35}s`, opacity: activeIndex === null || active ? 1 : 0.55, transition: 'opacity 0.3s' }}
            onMouseEnter={() => onActivate?.(i)}
            onMouseLeave={() => onActivate?.(null)}
          >
            <path
              d={`M160 ${y - 26} L260 ${y} L160 ${y + 26} L60 ${y} Z`}
              fill={live ? `rgba(212,162,89,${active ? 0.34 : 0.22})` : `rgba(255,255,255,${active ? 0.09 : 0.03})`}
              stroke={stroke}
              strokeWidth={active ? 1.8 : 1.1}
              strokeDasharray={live ? undefined : '5 4'}
            />
            <path
              d={`M60 ${y} L160 ${y + 26} L160 ${y + 36} L60 ${y + 10} Z M260 ${y} L160 ${y + 26} L160 ${y + 36} L260 ${y + 10} Z`}
              fill={live ? 'rgba(212,162,89,0.14)' : 'rgba(255,255,255,0.025)'}
              stroke={sideStroke}
            />
            <text x="160" y={y + 4} textAnchor="middle" fontSize="13" fontWeight="600" fill={live ? '#F5E2BC' : 'rgba(255,255,255,0.75)'}>
              {i + 1}
            </text>
            <text x="274" y={y + 4} fontSize="9" letterSpacing="1.2" fill={live ? GOLD : 'rgba(255,255,255,0.5)'}>
              {layer.status}
            </text>
          </g>
        );
      })}
      <path d={`M24 ${baseY + 62} H296`} stroke="rgba(212,162,89,0.35)" />
      <text x="160" y={baseY + 76} textAnchor="middle" fontSize="9" letterSpacing="2" fill="rgba(212,162,89,0.8)">
        {baseLabel.toUpperCase()}
      </text>
    </svg>
  );
};

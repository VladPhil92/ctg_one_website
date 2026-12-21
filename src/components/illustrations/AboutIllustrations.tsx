import React from 'react';
import { COLOMBIA_MAP_VIEWBOX, COLOMBIA_OFFICE_POINTS, COLOMBIA_OUTLINE_PATH } from '@/data/colombia-map';

const GOLD = '#D4A259';

const MAP_DOTS: Array<[number, number]> = Array.from({ length: 14 * 11 }, (_, n) => [(-60 + (n % 14) * 52), Math.floor(n / 14) * 68 - 10]);

/**
 * Cartographic map of Colombia (real Natural Earth outline, Mercator) with the three offices
 * placed at their real coordinates: Cartagena (administrative HQ), Sincelejo and Floridablanca.
 */
export const OfficesLink: React.FC<{
  className?: string;
  count: number;
  ariaLabel: string;
  cities: [string, string, string];
}> = ({ className, count, ariaLabel, cities }) => {
  const { width, height } = COLOMBIA_MAP_VIEWBOX;
  const a = COLOMBIA_OFFICE_POINTS.cartagena;
  const b = COLOMBIA_OFFICE_POINTS.sincelejo;
  const c = COLOMBIA_OFFICE_POINTS.floridablanca;
  const pad = 70;
  // Cartagena -> Sincelejo bows west; Sincelejo -> Floridablanca bows east, so the chain reads as one route.
  const arcs = [
    `M${a.x} ${a.y} Q ${a.x - 34} ${(a.y + b.y) / 2} ${b.x} ${b.y}`,
    `M${b.x} ${b.y} Q ${(b.x + c.x) / 2 + 60} ${(b.y + c.y) / 2 - 20} ${c.x} ${c.y}`,
  ];
  const points = [a, b, c].slice(0, Math.max(3, count));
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
      {arcs.map((d) => (
        <path key={d} d={d} stroke="url(#of-arc)" strokeWidth="1.8" strokeDasharray="6 8" className="about-map-arc" />
      ))}
      {points.map((p, i) => {
        const left = i < 2;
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

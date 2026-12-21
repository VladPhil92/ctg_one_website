import type { ReactElement } from 'react';

/* Decorative, original SVG illustrations (one per investment modality). Motion lives in globals.css (.inv-*) and is disabled under prefers-reduced-motion. */

const GOLD = '#e3b653';
const GOLD_SOFT = '#f3d98b';

function Frame({ children, id }: { children: React.ReactNode; id: string }) {
  return (
    <svg viewBox="0 0 240 120" role="presentation" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet" className="h-full w-full">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={GOLD_SOFT} stopOpacity="0.9" />
          <stop offset="1" stopColor={GOLD} stopOpacity="0.25" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="50%" cy="60%" r="60%">
          <stop offset="0" stopColor={GOLD} stopOpacity="0.28" />
          <stop offset="1" stopColor={GOLD} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="240" height="120" fill={`url(#${id}-glow)`} />
      <g stroke={GOLD} strokeOpacity="0.1">
        {[30, 60, 90].map(y => <line key={y} x1="0" x2="240" y1={y} y2={y} />)}
      </g>
      {children}
    </svg>
  );
}

function Growth() {
  const bars = [28, 44, 36, 62, 82];
  return (
    <Frame id="inv-a">
      {bars.map((h, i) => (
        <rect key={i} className="inv-bar" style={{ animationDelay: `${i * 120}ms` }} x={30 + i * 34} y={105 - h} width="22" height={h} rx="4" fill="url(#inv-a-g)" />
      ))}
      <polyline className="inv-line" points="41,70 75,52 109,60 143,36 177,18" fill="none" stroke={GOLD_SOFT} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
      <circle className="inv-pulse" cx="177" cy="18" r="5" fill={GOLD_SOFT} />
      <g transform="translate(196 52)" fill="none" stroke={GOLD} strokeWidth="2" opacity="0.85">
        <circle cx="16" cy="16" r="14" />
        <path d="M16 16 L16 2 A14 14 0 0 1 28 23 Z" fill={GOLD} fillOpacity="0.35" />
      </g>
    </Frame>
  );
}

function Franchise() {
  return (
    <Frame id="inv-b">
      <path d="M50 105 V58 H190 V105" fill="#101315" stroke={GOLD} strokeWidth="2" />
      <path d="M44 58 L56 34 H184 L196 58 Z" fill="url(#inv-b-g)" stroke={GOLD} strokeWidth="2" />
      {[0, 1, 2, 3, 4].map(i => (
        <path key={i} d={`M${56 + i * 25.6} 34 L${44 + i * 30.4} 58`} stroke="#080a0c" strokeOpacity="0.5" strokeWidth="2" />
      ))}
      <rect x="62" y="70" width="40" height="22" rx="3" fill={GOLD} fillOpacity="0.2" stroke={GOLD} />
      <rect x="112" y="70" width="18" height="35" rx="2" fill={GOLD} fillOpacity="0.15" stroke={GOLD} />
      <rect x="140" y="70" width="40" height="22" rx="3" fill={GOLD} fillOpacity="0.2" stroke={GOLD} />
      <g className="inv-sign">
        <rect x="88" y="14" width="64" height="16" rx="8" fill="#080a0c" stroke={GOLD_SOFT} />
        <circle cx="100" cy="22" r="3" fill={GOLD_SOFT} />
        <rect x="108" y="20" width="36" height="4" rx="2" fill={GOLD_SOFT} fillOpacity="0.7" />
      </g>
      <g className="inv-pulse" stroke={GOLD_SOFT} strokeWidth="2" fill="none" strokeLinecap="round">
        <path d="M205 40 h22 M216 29 v22" />
      </g>
    </Frame>
  );
}

function Financing() {
  const days = Array.from({ length: 12 }, (_, i) => i);
  return (
    <Frame id="inv-c">
      <rect x="28" y="20" width="108" height="86" rx="10" fill="#101315" stroke={GOLD} strokeWidth="2" />
      <rect x="28" y="20" width="108" height="20" rx="10" fill="url(#inv-c-g)" />
      <path d="M52 14 v12 M112 14 v12" stroke={GOLD_SOFT} strokeWidth="3" strokeLinecap="round" />
      {days.map(i => (
        <rect key={i} className={i === 5 ? 'inv-pulse' : undefined} x={38 + (i % 4) * 24} y={50 + Math.floor(i / 4) * 17} width="16" height="11" rx="3" fill={GOLD} fillOpacity={i === 5 ? 0.9 : 0.2} />
      ))}
      <g className="inv-coin-a"><circle cx="176" cy="84" r="16" fill="url(#inv-c-g)" stroke={GOLD} strokeWidth="2" /><text x="176" y="90" textAnchor="middle" fontSize="16" fontWeight="700" fill="#171207">$</text></g>
      <g className="inv-coin-b"><circle cx="204" cy="60" r="11" fill="url(#inv-c-g)" stroke={GOLD} strokeWidth="2" /><text x="204" y="65" textAnchor="middle" fontSize="12" fontWeight="700" fill="#171207">%</text></g>
      <path className="inv-flow" d="M142 70 C 152 40, 180 40, 192 52" fill="none" stroke={GOLD_SOFT} strokeWidth="2" strokeLinecap="round" strokeDasharray="4 6" />
    </Frame>
  );
}

function Lots() {
  const bottle = (x: number, delay: number) => (
    <g key={x} transform={`translate(${x} 0)`}><g className="inv-bottle" style={{ animationDelay: `${delay}ms` }}>
      <path d="M10 30 h8 v14 c0 6 6 10 6 20 v36 a4 4 0 0 1 -4 4 h-12 a4 4 0 0 1 -4 -4 v-36 c0 -10 6 -14 6 -20 Z" transform="translate(0 6)" fill="url(#inv-d-g)" stroke={GOLD} strokeWidth="2" />
      <rect x="2" y="68" width="20" height="18" rx="2" fill="#080a0c" fillOpacity="0.55" />
      <path d="M12 72 l3 6 h-6 Z" fill={GOLD_SOFT} />
      <rect x="8" y="26" width="8" height="5" rx="1" fill={GOLD_SOFT} />
    </g></g>
  );
  return (
    <Frame id="inv-d">
      {[28, 62, 96].map((x, i) => bottle(x, i * 160))}
      <rect x="150" y="62" width="62" height="44" rx="5" fill="#101315" stroke={GOLD} strokeWidth="2" />
      <path d="M150 78 h62 M181 62 v44" stroke={GOLD} strokeOpacity="0.5" />
      <rect x="156" y="36" width="50" height="26" rx="5" fill="#101315" stroke={GOLD_SOFT} strokeWidth="2" />
      <path d="M156 49 h50" stroke={GOLD_SOFT} strokeOpacity="0.5" />
      {[34, 54, 74].map((x, i) => <circle key={x} className="inv-bubble" style={{ animationDelay: `${i * 500}ms` }} cx={x + 6 + i * 34 - i * 14} cy="22" r="2.5" fill={GOLD_SOFT} />)}
    </Frame>
  );
}

export const investmentIllustrations: Record<string, () => ReactElement> = {
  acciones: Growth,
  franquicias: Franchise,
  financiamiento: Financing,
  lotes: Lots,
};

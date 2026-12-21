import React from 'react';

import styles from './EcosystemDirectorySection.module.css';

/**
 * Original, decorative SVG illustrations for the ecosystem directory cards.
 * They are purely visual (aria-hidden): the card text carries all meaning and
 * no illustration implies a maturity level. Motion is CSS-only and disabled
 * under prefers-reduced-motion in the module stylesheet.
 */

const GOLD = '#f1c75b';
const GOLD_DIM = '#d6ae56';

const Frame: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
  <svg viewBox="0 0 240 120" className={styles.art} role="presentation" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={GOLD} stopOpacity=".9" />
        <stop offset="1" stopColor={GOLD_DIM} stopOpacity=".25" />
      </linearGradient>
      <radialGradient id={`${id}-glow`} cx=".5" cy=".5" r=".5">
        <stop offset="0" stopColor={GOLD} stopOpacity=".28" />
        <stop offset="1" stopColor={GOLD} stopOpacity="0" />
      </radialGradient>
    </defs>
    <circle cx="120" cy="64" r="64" fill={`url(#${id}-glow)`} className={styles.glow} />
    {children}
  </svg>
);

const Stroke = { fill: 'none', stroke: GOLD, strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const Investment: React.FC = () => (
  <Frame id="inv">
    <path d="M20 100h200" {...Stroke} strokeOpacity=".3" />
    {/* bottle */}
    <g className={styles.float}>
      <path d="M104 100V56c0-6 6-8 6-18V22h12v16c0 10 6 12 6 18v44z" fill="url(#inv-g)" stroke={GOLD} strokeWidth="1.6" />
      <rect x="108" y="64" width="20" height="22" rx="3" fill="#050709" fillOpacity=".55" stroke={GOLD} strokeOpacity=".6" />
      <path d="M113 75h10M116 70v10" {...Stroke} strokeWidth={1.2} />
    </g>
    {/* growth bars = lote */}
    {[0, 1, 2, 3].map((i) => (
      <rect key={i} x={146 + i * 16} y={100 - (18 + i * 14)} width="10" height={18 + i * 14} rx="2" fill="url(#inv-g)" stroke={GOLD} strokeOpacity=".6" className={styles.bar} style={{ animationDelay: `${i * 0.18}s` }} />
    ))}
    <path d="M148 70 L164 58 L180 62 L196 36" {...Stroke} strokeDasharray="120" className={styles.draw} />
    <circle cx="196" cy="36" r="3.2" fill={GOLD} className={styles.pulse} />
    <circle cx="70" cy="90" r="6" {...Stroke} strokeOpacity=".5" className={styles.bubble} />
    <circle cx="84" cy="76" r="3" {...Stroke} strokeOpacity=".5" className={styles.bubble} style={{ animationDelay: '.8s' }} />
  </Frame>
);

const Pisao: React.FC = () => (
  <Frame id="pis">
    <path d="M20 100h200" {...Stroke} strokeOpacity=".3" />
    {/* terrace awning */}
    <path d="M52 52 L120 24 L188 52z" fill="url(#pis-g)" stroke={GOLD} strokeWidth="1.6" />
    <path d="M52 52q17 12 34 0 17 12 34 0 17 12 34 0 17 12 34 0" {...Stroke} />
    <path d="M60 52v48M180 52v48" {...Stroke} strokeOpacity=".6" />
    {/* table + stools */}
    <path d="M96 78h48M120 78v22M106 100h28" {...Stroke} />
    <path d="M84 84v16M156 84v16" {...Stroke} strokeOpacity=".6" />
    {/* hanging string lights */}
    <path d="M62 58q58 22 116 0" {...Stroke} strokeOpacity=".4" strokeWidth={1} />
    {[0, 1, 2, 3, 4].map((i) => (
      <circle key={i} cx={78 + i * 21} cy={i === 2 ? 69 : i % 2 ? 68 : 66} r="2.6" fill={GOLD} className={styles.twinkle} style={{ animationDelay: `${i * 0.35}s` }} />
    ))}
    {/* glasses */}
    <path d="M110 78l2-12h8l2 12M130 78l1-9h6l1 9" {...Stroke} strokeWidth={1.3} />
  </Frame>
);

const Knowledge: React.FC = () => {
  const nodes: Array<[number, number]> = [[120, 60], [70, 34], [176, 34], [60, 88], [182, 90], [120, 22], [120, 102]];
  const links: Array<[number, number]> = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [1, 5], [2, 5], [3, 6], [4, 6]];
  return (
    <Frame id="knw">
      {links.map(([a, b], i) => (
        <line key={i} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} stroke={GOLD} strokeOpacity=".35" strokeWidth="1.2" strokeDasharray="4 5" className={styles.flow} />
      ))}
      {nodes.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === 0 ? 9 : 5} fill={i === 0 ? 'url(#knw-g)' : '#050709'} stroke={GOLD} strokeWidth="1.5" className={i === 0 ? styles.pulse : styles.twinkle} style={{ animationDelay: `${i * 0.3}s` }} />
      ))}
      <path d="M115 60h10M120 55v10" {...Stroke} strokeWidth={1.3} />
    </Frame>
  );
};

const Author: React.FC = () => (
  <Frame id="jpv">
    <path d="M20 100h200" {...Stroke} strokeOpacity=".3" />
    {/* open book */}
    <g className={styles.float}>
      <path d="M120 40q-26-12-62-6v52q36-6 62 6z" fill="url(#jpv-g)" stroke={GOLD} strokeWidth="1.6" />
      <path d="M120 40q26-12 62-6v52q-36-6-62 6z" fill="url(#jpv-g)" fillOpacity=".7" stroke={GOLD} strokeWidth="1.6" />
      <path d="M120 40v52" {...Stroke} />
      <path d="M70 50q18-3 40 3M70 60q18-3 40 3M70 70q18-3 40 3M130 53q22-6 40-3M130 63q22-6 40-3" {...Stroke} strokeOpacity=".5" strokeWidth={1.1} />
    </g>
    {/* ideas rising */}
    <path d="M120 30v-8M104 32l-5-6M136 32l5-6" {...Stroke} className={styles.twinkle} />
    <path d="M176 100l10-26 10 26M180 92h12" {...Stroke} strokeOpacity=".6" />
    <path d="M44 100c0-8 4-14 8-14s8 6 8 14" {...Stroke} strokeOpacity=".6" />
    <circle cx="52" cy="78" r="4" {...Stroke} strokeOpacity=".6" />
  </Frame>
);

const Classroom: React.FC = () => (
  <Frame id="vlc">
    <path d="M20 100h200" {...Stroke} strokeOpacity=".3" />
    {/* building */}
    <path d="M60 100V54l60-26 60 26v46z" fill="url(#vlc-g)" fillOpacity=".5" stroke={GOLD} strokeWidth="1.6" />
    <path d="M52 54h136" {...Stroke} />
    <path d="M78 58v42M98 58v42M142 58v42M162 58v42" {...Stroke} strokeOpacity=".6" />
    <path d="M114 100V78h12v22" {...Stroke} />
    {/* board + graduation cap */}
    <g className={styles.float}>
      <path d="M104 14l16-8 16 8-16 8z" fill={GOLD} fillOpacity=".85" stroke={GOLD} />
      <path d="M110 19v6q10 5 20 0v-6" {...Stroke} strokeWidth={1.2} />
    </g>
    <circle cx="120" cy="44" r="5" {...Stroke} className={styles.pulse} />
    <path d="M200 100V76h20v24M204 84h12" {...Stroke} strokeOpacity=".5" />
  </Frame>
);

const Generic: React.FC = () => (
  <Frame id="gen">
    <path d="M20 100h200" {...Stroke} strokeOpacity=".3" />
    <circle cx="120" cy="58" r="26" fill="url(#gen-g)" fillOpacity=".6" stroke={GOLD} strokeWidth="1.6" className={styles.pulse} />
    <circle cx="120" cy="58" r="42" {...Stroke} strokeDasharray="3 7" strokeOpacity=".5" className={styles.flow} />
  </Frame>
);

const ART: Record<string, React.FC> = {
  investment: Investment,
  'craft-beer': Investment,
  pisao: Pisao,
  knowledge: Knowledge,
  'education-jp': Author,
  'learning-center': Classroom,
};

export const ServiceIllustration: React.FC<{ serviceId: string }> = ({ serviceId }) => {
  const Art = ART[serviceId] ?? Generic;
  return <Art />;
};

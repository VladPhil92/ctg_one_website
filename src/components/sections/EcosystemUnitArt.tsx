import React from 'react';
import styles from './EcosystemEvolution.module.css';

/* Original decorative SVG scenes, one per business unit. aria-hidden: card text carries the meaning
   and no scene implies a maturity level. Motion is CSS-only and disabled under reduced motion. */
const GOLD = '#f1c75b';
const DIM = '#d6ae56';
const S = { fill: 'none', stroke: GOLD, strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const Frame: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
  <svg viewBox="0 0 240 120" className={styles.art} role="presentation" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={GOLD} stopOpacity=".85" />
        <stop offset="1" stopColor={DIM} stopOpacity=".18" />
      </linearGradient>
    </defs>
    <path d="M20 104h200" {...S} strokeOpacity=".25" />
    {children}
  </svg>
);

const scenes: Record<string, () => React.ReactElement> = {
  education: () => (
    <Frame id="edu">
      <g className={styles.float}>
        <path d="M120 30 64 56l56 26 56-26z" fill="url(#edu-g)" stroke={GOLD} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M88 70v18c10 8 54 8 64 0V70" {...S} />
        <path d="M176 56v26" {...S} />
        <circle cx="176" cy="86" r="3" fill={GOLD} className={styles.pulse} />
      </g>
      {[0, 1, 2].map((i) => <circle key={i} cx={40 + i * 8} cy={40 + i * 10} r="1.8" fill={GOLD} className={styles.twinkle} style={{ animationDelay: `${i * .5}s` }} />)}
    </Frame>
  ),
  hospitality: () => (
    <Frame id="hos">
      <rect x="82" y="30" width="76" height="74" rx="4" fill="url(#hos-g)" stroke={GOLD} strokeWidth="1.6" />
      {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => (
        <rect key={`${r}${c}`} x={92 + c * 22} y={40 + r * 16} width="12" height="9" rx="1.5" fill="#050709" stroke={GOLD} strokeOpacity=".6" className={(r + c) % 2 ? styles.twinkle : undefined} style={{ animationDelay: `${(r * 3 + c) * .3}s` }} />
      )))}
      <path d="M110 104V90h20v14" {...S} />
    </Frame>
  ),
  realestate: () => (
    <Frame id="rea">
      <g className={styles.float}>
        <path d="M70 62 120 28l50 34" {...S} />
        <path d="M80 56v48h80V56" fill="url(#rea-g)" stroke={GOLD} strokeWidth="1.6" strokeLinejoin="round" />
        <rect x="108" y="76" width="24" height="28" rx="2" fill="#050709" stroke={GOLD} strokeOpacity=".7" />
      </g>
      <circle cx="190" cy="44" r="6" {...S} className={styles.pulse} />
      <path d="M196 44h18m-6 0v7" {...S} strokeOpacity=".7" />
    </Frame>
  ),
  tech: () => (
    <Frame id="tec">
      {[[60, 40], [180, 38], [56, 84], [184, 86]].map(([x, y], i) => (
        <g key={i}>
          <path d={`M${x} ${y}L120 62`} {...S} strokeOpacity=".5" className={styles.dashflow} />
          <circle cx={x} cy={y} r="6" fill="#050709" stroke={GOLD} strokeWidth="1.5" />
        </g>
      ))}
      <circle cx="120" cy="62" r="17" fill="url(#tec-g)" stroke={GOLD} strokeWidth="1.8" className={styles.pulse} />
      <path d="M112 62h16M120 54v16" {...S} stroke="#050709" />
    </Frame>
  ),
  veterinary: () => (
    <Frame id="vet">
      <g className={styles.float}>
        <ellipse cx="120" cy="74" rx="20" ry="16" fill="url(#vet-g)" stroke={GOLD} strokeWidth="1.5" />
        {[[92, 50], [110, 38], [130, 38], [148, 50]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="7" ry="9" fill="url(#vet-g)" stroke={GOLD} strokeWidth="1.5" />)}
      </g>
      <path d="M20 96h56l8-14 10 24 8-10h28" {...S} strokeOpacity=".7" className={styles.beat} />
    </Frame>
  ),
  dental: () => (
    <Frame id="den">
      <g className={styles.float}>
        <path d="M92 40c0-10 12-12 28-6 16-6 28-4 28 6 0 14-6 18-8 34-2 12-6 22-12 22-8 0-6-18-8-18s0 18-8 18c-6 0-10-10-12-22-2-16-8-20-8-34z" fill="url(#den-g)" stroke={GOLD} strokeWidth="1.6" strokeLinejoin="round" />
      </g>
      <path d="M176 38v14m-7-7h14" {...S} className={styles.twinkle} />
      <path d="M62 62v10m-5-5h10" {...S} className={styles.twinkle} style={{ animationDelay: '1s' }} />
    </Frame>
  ),
  legal: () => (
    <Frame id="leg">
      <path d="M120 26v78M96 104h48" {...S} />
      <g className={styles.sway}>
        <path d="M72 44h96" {...S} />
        <path d="M80 44 66 72h28zM160 44l-14 28h28z" fill="url(#leg-g)" stroke={GOLD} strokeWidth="1.5" strokeLinejoin="round" />
      </g>
      <circle cx="120" cy="26" r="4" fill={GOLD} />
    </Frame>
  ),
  credits: () => (
    <Frame id="cre">
      {[0, 1, 2, 3].map((i) => <ellipse key={i} cx="86" cy={96 - i * 10} rx="22" ry="7" fill="url(#cre-g)" stroke={GOLD} strokeWidth="1.4" />)}
      <path d="M124 70h60m-10-10 10 10-10 10" {...S} className={styles.dashflow} />
      <circle cx="196" cy="46" r="14" {...S} className={styles.pulse} />
      <path d="M196 40v12m-4-9h8" {...S} strokeOpacity=".7" />
    </Frame>
  ),
  gastrobar: () => (
    <Frame id="gas">
      <g className={styles.float}>
        <path d="M92 36h56l-28 34z" fill="url(#gas-g)" stroke={GOLD} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M120 70v28M104 100h32" {...S} />
        <circle cx="148" cy="34" r="6" {...S} />
      </g>
      {[0, 1, 2].map((i) => <circle key={i} cx={112 + i * 8} cy="60" r="1.8" fill={GOLD} className={styles.bubble} style={{ animationDelay: `${i * .9}s` }} />)}
    </Frame>
  ),
  craftbeer: () => (
    <Frame id="crb">
      <g className={styles.float}>
        <path d="M104 100V56c0-6 6-8 6-18V22h12v16c0 10 6 12 6 18v44z" fill="url(#crb-g)" stroke={GOLD} strokeWidth="1.6" />
        <rect x="108" y="64" width="20" height="22" rx="3" fill="#050709" fillOpacity=".55" stroke={GOLD} strokeOpacity=".6" />
      </g>
      {[0, 1, 2, 3].map((i) => <circle key={i} cx={152 + (i % 2) * 10} cy="84" r="2" fill={GOLD} className={styles.bubble} style={{ animationDelay: `${i * .7}s` }} />)}
      <path d="M170 96h30l-4-30h-22z" {...S} strokeOpacity=".7" />
    </Frame>
  ),
  guestlogistics: () => (
    <Frame id="gue">
      <path d="M44 88C80 88 80 40 120 40s40 48 76 48" {...S} strokeOpacity=".55" className={styles.dashflow} />
      <circle cx="44" cy="88" r="5" fill="#050709" stroke={GOLD} strokeWidth="1.5" />
      <circle cx="196" cy="88" r="5" fill="#050709" stroke={GOLD} strokeWidth="1.5" />
      <g className={styles.float}>
        <rect x="104" y="46" width="32" height="26" rx="4" fill="url(#gue-g)" stroke={GOLD} strokeWidth="1.6" />
        <path d="M114 46v-6h12v6" {...S} />
      </g>
    </Frame>
  ),
};

export const EcosystemUnitArt: React.FC<{ unitId: string }> = ({ unitId }) => {
  const scene = scenes[unitId] ?? scenes.tech;
  return scene();
};

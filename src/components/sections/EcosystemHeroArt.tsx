import React from 'react';
import styles from './EcosystemEvolution.module.css';

const GOLD = '#f1c75b';
const GOLD_DIM = '#d6ae56';

/* Decorative constellation: shared technology core with three orbits of business nodes.
   Purely visual (aria-hidden); it implies no maturity level for any unit. */
const orbit = (r: number, count: number, offset = 0) =>
  Array.from({ length: count }, (_, i) => {
    const a = ((i / count) * 360 + offset) * (Math.PI / 180);
    return { x: +(260 + r * Math.cos(a)).toFixed(1), y: +(260 + r * Math.sin(a)).toFixed(1) };
  });

const inner = orbit(96, 3, 20);
const mid = orbit(158, 4, 45);
const outer = orbit(220, 4, 0);

export const EcosystemHeroArt: React.FC = () => (
  <div className={styles.heroArt} aria-hidden="true">
    <svg viewBox="0 0 520 520" fill="none" focusable="false" role="presentation">
      <defs>
        <radialGradient id="eco-hub" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor={GOLD} stopOpacity=".55" />
          <stop offset="1" stopColor={GOLD} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="eco-core" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={GOLD} />
          <stop offset="1" stopColor="#9a7430" />
        </linearGradient>
      </defs>
      <circle cx="260" cy="260" r="150" fill="url(#eco-hub)" className={styles.hubGlow} />

      <g className={styles.ringSlow}>
        <circle cx="260" cy="260" r="220" stroke={GOLD_DIM} strokeOpacity=".22" strokeDasharray="2 9" />
        {outer.map((p, i) => (
          <g key={`o${i}`}>
            <line x1="260" y1="260" x2={p.x} y2={p.y} stroke={GOLD_DIM} strokeOpacity=".18" className={styles.spoke} />
            <circle cx={p.x} cy={p.y} r="11" fill="#070a0e" stroke={GOLD_DIM} strokeOpacity=".6" />
            <circle cx={p.x} cy={p.y} r="3.5" fill={GOLD} className={i % 2 ? styles.nodeLive : undefined} />
          </g>
        ))}
      </g>
      <g className={styles.ringMid}>
        <circle cx="260" cy="260" r="158" stroke={GOLD_DIM} strokeOpacity=".3" />
        {mid.map((p, i) => (
          <g key={`m${i}`}>
            <circle cx={p.x} cy={p.y} r="9" fill="#070a0e" stroke={GOLD} strokeOpacity=".55" />
            <circle cx={p.x} cy={p.y} r="3" fill={GOLD} fillOpacity=".85" className={i % 2 ? undefined : styles.nodeLive} />
          </g>
        ))}
      </g>
      <g className={styles.ringFast}>
        <circle cx="260" cy="260" r="96" stroke={GOLD} strokeOpacity=".3" strokeDasharray="1 7" />
        {inner.map((p, i) => (
          <circle key={`i${i}`} cx={p.x} cy={p.y} r="5" fill={GOLD} fillOpacity=".8" />
        ))}
      </g>

      <circle cx="260" cy="260" r="46" fill="#070a0e" stroke="url(#eco-core)" strokeWidth="2" />
      <circle cx="260" cy="260" r="36" stroke={GOLD} strokeOpacity=".35" />
      <text x="260" y="266" textAnchor="middle" fontSize="17" fontWeight="700" letterSpacing="2" fill={GOLD} fontFamily="var(--font-outfit), system-ui, sans-serif">CTG</text>
    </svg>
  </div>
);
